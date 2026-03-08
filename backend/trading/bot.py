import time
import logging
import threading
from django.utils import timezone
from market.models import Symbol
from market.services import MarketDataService
from ml_engine.services import PredictionService
from .alpaca_client import AlpacaService
from .services import OptionEngine
from .bot_state import BOT_STATE

logger = logging.getLogger(__name__)

def run_live_bot(config):
    """
    Background thread that continuously checks the market, runs predictions, 
    and executes trades via Alpaca.
    """
    logger.info("Starting Live Option Trading Bot...")
    
    symbol_name = config.get('symbol', 'SPY')
    timeframe = config.get('timeframe', '5m')
    entry_model_id = config.get('entry_model_id')
    exit_model_id = config.get('exit_model_id')
    
    risk_pct = float(config.get('risk_pct', 0.10))
    tp_pct = float(config.get('tp_pct', 0.20))
    sl_pct = float(config.get('sl_pct', 0.10))
    strike_offset = int(config.get('strike_offset', 1))
    
    use_manual_exit = config.get('use_manual_exit', True)
    use_reversal_exit = config.get('use_reversal_exit', False)
    prediction_interval_str = config.get('prediction_interval', '1m')
    
    def interval_to_seconds(interval_str):
        if interval_str.endswith('s'):
            return int(interval_str[:-1])
        if interval_str.endswith('m'):
            return int(interval_str[:-1]) * 60
        return 60 # Default
        
    sleep_seconds = interval_to_seconds(prediction_interval_str)
    logger.info(f"Bot scheduled to run every {sleep_seconds} seconds. Manual Exit: {use_manual_exit}, Reversal Exit: {use_reversal_exit}")

    try:
        symbol = Symbol.objects.get(name=symbol_name)
    except Symbol.DoesNotExist:
        logger.error(f"Symbol {symbol_name} not found. Bot stopping.")
        BOT_STATE['is_running'] = False
        return

    market_service = MarketDataService()
    prediction_service = PredictionService()
    alpaca_service = AlpacaService()
    
    # State tracking
    
    # SYNC: Pick up any existing Alpaca positions if they aren't in BOT_STATE
    # This ensures that if the bot is restarted, it still monitors active trades
    try:
        existing_positions = alpaca_service.get_positions()
        if existing_positions:
            logger.info(f"Found {len(existing_positions)} existing Alpaca positions. Syncing...")
            for ap in existing_positions:
                # We only sync if we don't already have it (though on startup BOT_STATE is empty)
                # Note: We use the underlying symbol (like 'SPY') as the key in BOT_STATE['open_positions']
                # Alpaca positions for options have symbols like 'SPY231215C00450000'
                # We need to extract the underlying if possible, or use the option symbol if not.
                # For now, let's assume we map it back to the symbol name in the config if it matches.
                
                ap_symbol = ap['symbol']
                if ap_symbol.startswith(symbol_name):
                    if symbol_name not in BOT_STATE['open_positions']:
                        logger.info(f"Syncing existing position {ap_symbol} for {symbol_name}")
                        # Reconstruct a basic state for monitoring
                        # We might not know exact entry_underlying, tp_level, or sl_level
                        # So we apply current config defaults from the bot start
                        
                        current_underlying_price = current_price if 'current_price' in locals() else float(ap.get('lastday_price', 0))
                        
                        # Recalculate levels based on current bot parameters
                        tp_underlying_move = tp_pct / 10.0
                        sl_underlying_move = sl_pct / 10.0
                        
                        # Determine type from symbol (heuristic)
                        pos_type = 'BULLISH' if 'C' in ap_symbol[len(symbol_name):len(symbol_name)+10] else 'BEARISH'
                        
                        if pos_type == 'BULLISH':
                            tp_level = current_underlying_price * (1 + tp_underlying_move)
                            sl_level = current_underlying_price * (1 - sl_underlying_move)
                        else:
                            tp_level = current_underlying_price * (1 - tp_underlying_move)
                            sl_level = current_underlying_price * (1 + sl_underlying_move)

                        BOT_STATE['open_positions'][symbol_name] = {
                            "symbol": ap_symbol,
                            "qty": int(ap['qty']),
                            "entry_underlying": current_underlying_price, # Fallback
                            "type": pos_type,
                            "order_id": "SYNCED",
                            "tp_level": tp_level,
                            "sl_level": sl_level,
                            "use_manual_exit": use_manual_exit,
                            "use_reversal_exit": use_reversal_exit,
                            "actual_pnl": float(ap.get('unrealized_plpc', 0))
                        }
    except Exception as e:
        logger.error(f"Failed to sync existing positions: {e}")

    while BOT_STATE['is_running']:
        start_tick = time.time()
        try:
            logger.info(f"Checking pulse for {symbol_name} (Tick: {timezone.now().strftime('%H:%M:%S')})...")
            
            # Fetch latest data
            data = market_service.fetch_ohlcv(symbol_name, interval=timeframe)
            if not data:
                logger.warning(f"No data received for {symbol_name}")
                # We'll still wait the interval
            else:
                current_price = float(data[-1].close)
                
                # Use specific model IDs if provided in the config
                prediction = prediction_service.predict_next_move(
                    symbol_name, timeframe, 
                    cont_model_id=entry_model_id, 
                    rev_model_id=exit_model_id
                )
                
                if symbol_name not in BOT_STATE['open_positions']:
                    # ENTRY LOGIC
                    if prediction:
                        direction = None
                        # Simplistic confidence threshold for now (e.g. > 0.6)
                        if prediction['prob_continuation'] > 0.6 and prediction['prob_continuation'] > prediction['prob_reversal'] + 0.1:
                            direction = 'BULLISH'
                        elif prediction['prob_reversal'] > 0.6 and prediction['prob_reversal'] > prediction['prob_continuation'] + 0.1:
                            direction = 'BEARISH'
                        
                        # Create Signal record for history and dashboard
                        from .models import Signal
                        trigger_ts = prediction.get('timestamp')
                        if trigger_ts is not None and not isinstance(trigger_ts, str):
                            # Convert numpy.datetime64 or pandas.Timestamp to python datetime
                            import pandas as pd
                            if hasattr(trigger_ts, 'to_pydatetime'):
                                trigger_ts = trigger_ts.to_pydatetime()
                            elif hasattr(trigger_ts, 'astype'):
                                # Likely numpy.datetime64
                                trigger_ts = pd.Timestamp(trigger_ts).to_pydatetime()

                            # Ensure timezone awareness
                            if timezone.is_naive(trigger_ts):
                                trigger_ts = timezone.make_aware(trigger_ts, timezone.get_current_timezone())
                        
                        # DEDUPLICATION: Check if signal already exists for this symbol/timeframe/timestamp
                        if not Signal.objects.filter(symbol=symbol, timeframe=timeframe, timestamp=trigger_ts).exists():
                            Signal.objects.create(
                                symbol=symbol,
                                timeframe=timeframe,
                                timestamp=trigger_ts or timezone.now(),
                                direction=direction or 'NEUTRAL',
                                confidence=float(max(prediction.get('prob_continuation', 0), prediction.get('prob_reversal', 0))),
                                prob_bullish=float(prediction.get('prob_continuation', 0)),
                                prob_bearish=float(prediction.get('prob_reversal', 0)),
                                prob_neutral=float(prediction.get('prob_neutral', 0)),
                                strike_call=prediction.get('strike_call'),
                                strike_put=prediction.get('strike_put'),
                                status='NEW'
                            )
                        else:
                            logger.info(f"Skipping duplicate signal for {symbol_name} {timeframe} at {trigger_ts}")

                        if direction:
                            logger.info(f"ENTRY SIGNAL: {direction} (Conf {max(prediction['prob_continuation'], prediction['prob_reversal']):.2f})")
                            
                            # Fetch Alpaca Account to size position
                            account = alpaca_service.get_account()
                            if account:
                                buying_power = float(account['buying_power'])
                                bet_size = buying_power * risk_pct
                                
                                # Use OptionEngine to select a real OCC option symbol
                                option_data = OptionEngine.select_best_option(symbol_name, current_price, prediction['direction'])
                                
                                if option_data:
                                    real_option_symbol = option_data['option_symbol']
                                    premium_estimate = float(option_data['estimated_premium'])
                                    qty = max(1, int(bet_size / (premium_estimate * 100))) 
                                    
                                    logger.info(f"Submitting Alpaca Order for {real_option_symbol}, QTY: {qty}")
                                    order = alpaca_service.submit_option_order(real_option_symbol, qty, 'BUY')
                                    
                                    if order:
                                        logger.info(f"Order submitted! ID: {order['id']}")
                                        
                                        # Calculate Exit Levels (Underlying Price)
                                        # Leverage assumption: 1% underlying = 10% option
                                        tp_underlying_move = tp_pct / 10.0
                                        sl_underlying_move = sl_pct / 10.0
                                        
                                        if direction == 'BULLISH':
                                            tp_level = current_price * (1 + tp_underlying_move)
                                            sl_level = current_price * (1 - sl_underlying_move)
                                        else: # BEARISH (Puts)
                                            tp_level = current_price * (1 - tp_underlying_move)
                                            sl_level = current_price * (1 + sl_underlying_move)

                                        # Track the position in BOT_STATE for API visibility
                                        BOT_STATE['open_positions'][symbol_name] = {
                                            "symbol": real_option_symbol,
                                            "qty": qty,
                                            "entry_underlying": current_price,
                                            "type": direction,
                                            "order_id": order['id'],
                                            "tp_level": tp_level,
                                            "sl_level": sl_level,
                                            "use_manual_exit": use_manual_exit,
                                            "use_reversal_exit": use_reversal_exit
                                        }
                                    else:
                                        logger.error(f"Failed to submit order for {real_option_symbol}")
                                else:
                                    logger.error(f"OptionEngine failed to select a contract for {direction} on {symbol_name}")
                            else:
                                logger.error("Failed to fetch Alpaca account for sizing.")
                
                # EXIT LOGIC - Outside the entry condition
                if symbol_name in BOT_STATE['open_positions']:
                    pos = BOT_STATE['open_positions'][symbol_name]
                    logger.info(f"Holding {pos['symbol']}. Checking exits...")
                    
                    # Fetch actual position performance from Alpaca for accuracy
                    alpaca_pos_data = alpaca_service.get_positions()
                    actual_pnl_pct = 0.0
                    pos_matched = False
                    
                    for ap in alpaca_pos_data:
                        if ap['symbol'] == pos['symbol']:
                            actual_pnl_pct = float(ap['unrealized_plpc'])
                            pos_matched = True
                            # Optional: Update BOT_STATE with actual P/L for UI
                            BOT_STATE['open_positions'][symbol_name]['actual_pnl'] = actual_pnl_pct
                            break
                    
                    if not pos_matched:
                        logger.warning(f"Active position {pos['symbol']} not found in Alpaca. Logic may be out of sync.")
                        # Fallback to simulated or skip
                        price_change_pct = (current_price - pos['entry_underlying']) / pos['entry_underlying']
                        if pos['type'] == 'BEARISH':
                            price_change_pct = -price_change_pct
                        actual_pnl_pct = price_change_pct * 10
                    
                    should_exit = False
                    exit_reason = ""
                    
                    if use_manual_exit:
                        if actual_pnl_pct >= tp_pct:
                            should_exit = True
                            exit_reason = f"TAKE_PROFIT ({actual_pnl_pct*100:.1f}%)"
                        elif actual_pnl_pct <= -sl_pct:
                            should_exit = True
                            exit_reason = f"STOP_LOSS ({actual_pnl_pct*100:.1f}%)"
                            
                    if not should_exit and use_reversal_exit and prediction:
                        # Check Exit Model Reversal
                        if pos['type'] == 'BULLISH' and prediction['prob_reversal'] > 0.6:
                             should_exit = True
                             exit_reason = "MODEL_REVERSAL"
                        elif pos['type'] == 'BEARISH' and prediction['prob_continuation'] > 0.6:
                             should_exit = True
                             exit_reason = "MODEL_REVERSAL"
                             
                    if should_exit:
                        logger.info(f"EXIT SIGNAL: {exit_reason}. Closing {pos['symbol']}")
                        
                        # Create EXIT Signal record for dashboard
                        from .models import Signal
                        Signal.objects.create(
                            symbol=symbol, # This is the Symbol instance from line 46
                            timeframe=timeframe,
                            timestamp=timezone.now(),
                            direction='EXIT',
                            confidence=1.0,
                            status='NEW',
                            recommended_strike=current_price # Exit price
                        )
                        
                        res = alpaca_service.close_position(pos['symbol'])
                        if res:
                            logger.info(f"Position closed successfully: {res}")
                        else:
                            logger.error(f"Failed to close position: {pos['symbol']}")
                        del BOT_STATE['open_positions'][symbol_name]
            
        except Exception as e:
            logger.error(f"Live Bot Error: {e}")
            
        # Responsive sleep loop
        elapsed = time.time() - start_tick
        remaining = max(0, sleep_seconds - elapsed)
        if remaining > 0 and BOT_STATE['is_running']:
            logger.info(f"Cycle complete in {elapsed:.2f}s. Sleeping for {remaining:.2f}s...")
            while BOT_STATE['is_running'] and (time.time() - start_tick) < sleep_seconds:
                time.sleep(1)

    logger.info("Live Bot stopped gracefully.")
