from datetime import date, timedelta
from decimal import Decimal
import math
from .models import Signal, Trade
from market.models import Symbol
from ml_engine.services import PredictionService
from django.utils import timezone
import logging

logger = logging.getLogger(__name__)

class OptionEngine:
    """
    Handles logic for selecting the best option contract for 0DTE trading.
    """
    
    @staticmethod
    def select_best_option(symbol_name: str, current_price: float, direction: str):
        """
        Selects the optimal 0DTE strike based on current price and direction.
        Returns a dict with option details.
        """
        # 1. Determine Expiration (Today for 0DTE)
        expiry = date.today()
        
        # 2. Determine Strike
        # For 0DTE, we often want ATM or slightly OTM for gamma exposure.
        # Simple Logic: round to nearest whole number or 0.5 depending on price
        
        strike_interval = 1.0
        if current_price < 20: 
            strike_interval = 0.5
        elif current_price > 200:
            strike_interval = 5.0 # For indices like SPY it is usually 1.0 actually, but let's assume 1.0 for SPY
            if symbol_name in ['SPY', 'QQQ', 'IWM']:
                strike_interval = 1.0
        
        if direction == 'BULLISH':
            # Select slightly OTM Call (Next strike above price)
            raw_target = math.ceil(current_price / strike_interval) * strike_interval
            if raw_target == current_price:
                 strike = raw_target + strike_interval
            else:
                 strike = raw_target
            contract_type = 'CALL'
            
        elif direction == 'BEARISH':
             # Select slightly OTM Put (Next strike below price)
            raw_target = math.floor(current_price / strike_interval) * strike_interval
            if raw_target == current_price:
                 strike = raw_target - strike_interval
            else:
                 strike = raw_target
            contract_type = 'PUT'
        else:
            return None

        # 3. Construct Symbol (Simulated)
        # Format: SPY230515C00400000
        expiry_str = expiry.strftime('%y%m%d')
        type_char = 'C' if contract_type == 'CALL' else 'P'
        strike_str = f"{int(strike*1000):08d}"
        option_symbol = f"{symbol_name}{expiry_str}{type_char}{strike_str}"
        
        # 4. Estimate Premium (Heuristic for simulation)
        # 0DTE ATM is roughly 0.2% - 0.5% of spot depending on VIX.
        # Let's assume 0.3% of spot for ATM.
        # Moneyness impact:
        dist = abs(current_price - strike)
        intrinsic = 0.0
        if contract_type == 'CALL':
            intrinsic = max(0, current_price - strike)
        else:
            intrinsic = max(0, strike - current_price)
            
        time_value_estimate = current_price * 0.003 # 0.3% base
        # Decay time value as it gets further OTM?
        # Simplified: Premium = Intrinsic + TimeValue
        premium_estimate = intrinsic + time_value_estimate
        
        return {
            "option_symbol": option_symbol,
            "strike": Decimal(str(strike)),
            "expiry": expiry,
            "contract_type": contract_type,
            "estimated_premium": Decimal(f"{premium_estimate:.2f}")
        }

class TradingService:
    def __init__(self):
        self.prediction_service = PredictionService()
        self.option_engine = OptionEngine()
        
    def process_live_prediction(self, symbol_name: str, timeframe: str):
        """
        Orchestrates prediction and signal generation.
        """
        try:
            # 1. Get Prediction
            pred = self.prediction_service.predict_next_move(symbol_name, timeframe)
            
            if not pred:
                logger.warning("No prediction returned.")
                return None
                
            direction = pred['direction']
            confidence = pred['confidence']
            price = pred['close_price']
            
            # 2. Check Thresholds
            CONFIDENCE_THRESHOLD = 0.7 
            
            if direction in ['BULLISH', 'BEARISH'] and confidence >= CONFIDENCE_THRESHOLD:
                # 3. Create Signal
                symbol_obj = Symbol.objects.get(name=symbol_name)
                
                # Select Option
                option_data = self.option_engine.select_best_option(symbol_name, price, direction)
                
                signal = Signal.objects.create(
                    symbol=symbol_obj,
                    timestamp=timezone.now(),
                    direction=direction,
                    confidence=confidence,
                    predicted_move=pred.get('prob_continuation', 0), 
                    recommended_strike=option_data['strike'] if option_data else None,
                    recommended_expiry=option_data['expiry'] if option_data else None,
                    status='NEW'
                )
                
                # 4. Auto-Trade Execution (Simulated)
                if option_data:
                    trade = Trade.objects.create(
                        signal=signal,
                        symbol=symbol_obj,
                        asset_type='OPTION',
                        option_symbol=option_data['option_symbol'],
                        strike=option_data['strike'],
                        expiry=option_data['expiry'],
                        contract_type=option_data['contract_type'],
                        entry_time=timezone.now(),
                        entry_price=option_data['estimated_premium'],
                        quantity=1, 
                        status='OPEN'
                    )
                    signal.status = 'PROCESSED'
                    signal.save()
                    
                    return {
                        "signal": signal,
                        "trade": trade,
                        "option": option_data
                    }
                else:
                    return {
                        "signal": signal,
                        "message": "Signal generated but no option found."
                    }
                    
            return None

        except Exception as e:
            logger.error(f"Error in trading process: {e}")
            return None
