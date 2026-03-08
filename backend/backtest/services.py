import pandas as pd
import numpy as np
from scipy.stats import norm
import math
from datetime import timedelta
from market.models import MarketData, Symbol
from ml_engine.feature_engineering import FeatureEngineer
from ml_engine.models import MLModel
from trading.services import OptionEngine
import joblib
import logging

logger = logging.getLogger(__name__)

def calculate_black_scholes(S, K, T, r, sigma, option_type='CALL'):
    """
    Calculate Option Price and Greeks using Black-Scholes Model.
    S = Current stock price
    K = Strike price
    T = Time to expiration (in years).
    r = Risk-free interest rate
    sigma = Volatility
    Returns a dict with price and greeks (delta, gamma, theta, vega).
    """
    if T <= 0:
        intrinsic = max(0.0, S - K) if option_type == 'CALL' else max(0.0, K - S)
        return {
            'price': intrinsic, 
            'delta': 1.0 if (option_type == 'CALL' and S > K) else (-1.0 if (option_type == 'PUT' and K > S) else 0.0),
            'gamma': 0.0,
            'theta': 0.0,
            'vega': 0.0
        }

    # Ensure sigma is positive and not zero to avoid division by zero
    sigma = max(0.0001, sigma)
    
    d1 = (math.log(S / K) + (r + 0.5 * sigma ** 2) * T) / (sigma * math.sqrt(T))
    d2 = d1 - sigma * math.sqrt(T)

    pdf_d1 = (1 / math.sqrt(2 * math.pi)) * math.exp(-0.5 * d1 ** 2)

    if option_type == 'CALL':
        price = S * norm.cdf(d1) - K * math.exp(-r * T) * norm.cdf(d2)
        delta = norm.cdf(d1)
        # Theta for Call
        theta = (- (S * pdf_d1 * sigma) / (2 * math.sqrt(T)) 
                 - r * K * math.exp(-r * T) * norm.cdf(d2))
    else:  # 'PUT'
        price = K * math.exp(-r * T) * norm.cdf(-d2) - S * norm.cdf(-d1)
        delta = norm.cdf(d1) - 1
        # Theta for Put
        theta = (- (S * pdf_d1 * sigma) / (2 * math.sqrt(T)) 
                 + r * K * math.exp(-r * T) * norm.cdf(-d2))

    gamma = pdf_d1 / (S * sigma * math.sqrt(T))
    vega = S * math.sqrt(T) * pdf_d1 / 100.0  # Common to express vega as price change per 1% vol change

    return {
        'price': max(0.01, price), 
        'delta': delta,
        'gamma': gamma,
        'theta': theta / 365.0, # Daily theta
        'vega': vega
    }

class BacktestEngine:
    def __init__(self):
        self.feature_engineer = FeatureEngineer()
        self.option_engine = OptionEngine()
    
    def run_backtest(self, symbol_name, timeframe, start_date=None, end_date=None, 
                    initial_capital=10000.0, risk_per_trade_pct=0.20, 
                    tp_percent=1.0, sl_percent=0.20, 
                    confidence_threshold=0.60, strike_offset=0):
        
        # 1. Fetch Data
        try:
            symbol = Symbol.objects.get(name=symbol_name)
        except Symbol.DoesNotExist:
             return {"error": f"Symbol {symbol_name} not found"}
             
        qs = MarketData.objects.filter(symbol=symbol, timeframe=timeframe)
        if start_date:
            qs = qs.filter(timestamp__gte=start_date)
        if end_date:
            qs = qs.filter(timestamp__lte=end_date)
        qs = qs.order_by('timestamp')
        
        data = list(qs.values())
        if not data:
            return {"error": "No data found"}
            
        df = pd.DataFrame(data)

        # Convert cols
        for col in ['open', 'high', 'low', 'close', 'volume']:
            if col in df.columns:
                df[col] = df[col].astype(float)
        df.rename(columns={'open': 'Open', 'high': 'High', 'low': 'Low', 'close': 'Close', 'volume': 'Volume'}, inplace=True)
        
        # 2. Features
        df = self.feature_engineer.add_features(df)
        
        # Calculate historical volatility for BS model (Using 5-day rolling return std dev roughly annualized)
        df['returns'] = df['Close'].pct_change()
        # Assume 252 trading days. If intervals are 5m, roughly 78 periods per day. Total periods/year = 19656.
        annualization_factor = math.sqrt(252 * 78) if timeframe == '5m' else math.sqrt(252 * 26) # 15m
        df['volatility'] = df['returns'].rolling(window=78).std() * annualization_factor
        # Fallback volatility if rolling not available yet
        default_iv = 0.15 
        df['volatility'] = df['volatility'].fillna(default_iv)
        
        # 3. Load Models (Check for active models)
        cont_model_record = MLModel.objects.filter(symbol=symbol, timeframe=timeframe, model_type='CONTINUATION', is_active=True).last()
        rev_model_record = MLModel.objects.filter(symbol=symbol, timeframe=timeframe, model_type='REVERSAL', is_active=True).last()
        
        if not cont_model_record or not rev_model_record:
            return {"error": "Backtest requires active trained models for this symbol/timeframe"}
            
        try:
            cont_model = joblib.load(cont_model_record.model_path)
            rev_model = joblib.load(rev_model_record.model_path)
        except Exception as e:
            return {"error": f"Failed to load models: {str(e)}"}
        
        feature_cols = [c for c in df.columns if c not in ['id', 'symbol_id', 'timestamp', 'created_at', 'updated_at', 'future_close', 'target_continuation', 'target_reversal', 'timeframe', 'prob_cont', 'prob_rev', 'returns', 'volatility']]
        valid_cols = [c for c in feature_cols if c in df.columns]
        
        # 4. Vectorized Prediction
        X = df[valid_cols]
        prob_cont = cont_model.predict_proba(X)[:, 1]
        prob_rev = rev_model.predict_proba(X)[:, 1]
        
        df['prob_cont'] = prob_cont
        df['prob_rev'] = prob_rev
        
        # 5. Simulation Loop
        capital = initial_capital
        equity_curve = []
        trades = []
        open_trade = None
        
        # Pre-calculated strike interval logic (simplified)
        strike_interval = 1.0
        if symbol_name in ['QQQ', 'SPY']: strike_interval = 1.0 # QQQ/SPY strikes are usually 1.0
        
        risk_free_rate = 0.045 # 4.5% Risk Free Rate

        for i, row in df.iterrows():
            timestamp = row['timestamp']
            price = row['Close']
            current_iv = row['volatility']
            
            # Helper to calculate Time to Expiration in Years
            ts_et = timestamp.tz_convert('US/Eastern') if timestamp.tzinfo else timestamp
            ts_pt = timestamp.tz_convert('US/Pacific') if timestamp.tzinfo else timestamp # Assume PT for requested windows
            
            market_close = ts_et.replace(hour=16, minute=0, second=0, microsecond=0)
            if ts_et > market_close: 
                time_to_expiry_years = 0 # Expired
            else:
                minutes_to_close = (market_close - ts_et).total_seconds() / 60.0
                time_to_expiry_years = minutes_to_close / (365.0 * 24 * 60) # Fraction of a year
            
            # Update Open Trade PnL
            if open_trade:
                # 1. First, check if TP/SL were hit during this candle using High/Low
                # For CALL: High price is best for TP, Low price is best for SL check
                # For PUT: Low price is best for TP, High price is best for SL check
                
                check_prices = [row['High'], row['Low']]
                hit_exit = False
                exit_reason = ""
                exit_premium = 0.0
                
                for p in check_prices:
                    bs_check = calculate_black_scholes(
                        S=p, 
                        K=open_trade['strike'], 
                        T=time_to_expiry_years, 
                        r=risk_free_rate, 
                        sigma=current_iv, 
                        option_type=open_trade['type']
                    )
                    temp_premium = bs_check['price']
                    temp_pnl_pct = (temp_premium - open_trade['entry_price']) / open_trade['entry_price']
                    
                    if temp_pnl_pct >= tp_percent:
                        hit_exit = True
                        exit_reason = "TP"
                        exit_premium = open_trade['entry_price'] * (1 + tp_percent)
                        break
                    elif temp_pnl_pct <= -sl_percent:
                        hit_exit = True
                        exit_reason = "SL"
                        exit_premium = open_trade['entry_price'] * (1 - sl_percent)
                        break

                # 2. If not hit by High/Low, check Close for EOD or update current
                if not hit_exit:
                    bs_close = calculate_black_scholes(
                        S=price, 
                        K=open_trade['strike'], 
                        T=time_to_expiry_years, 
                        r=risk_free_rate, 
                        sigma=current_iv, 
                        option_type=open_trade['type']
                    )
                    new_premium = bs_close['price']
                    open_trade['current_premium'] = new_premium
                    
                    # Record Greeks
                    open_trade['delta'] = bs_close['delta']
                    open_trade['gamma'] = bs_close['gamma']
                    open_trade['theta'] = bs_close['theta']
                    open_trade['vega'] = bs_close['vega']
                    
                    pnl_pct = (new_premium - open_trade['entry_price']) / open_trade['entry_price']
                    
                    if ts_et.hour >= 15 and ts_et.minute >= 55:
                        hit_exit = True
                        exit_reason = "EOD"
                        exit_premium = new_premium
                
                if hit_exit:
                    raw_pnl = (exit_premium - open_trade['entry_price']) * 100 * open_trade['contracts']
                    capital += (open_trade['entry_price'] * 100 * open_trade['contracts']) + raw_pnl
                    open_trade['status'] = 'CLOSED'
                    open_trade['exit_reason'] = exit_reason
                    open_trade['exit_time'] = timestamp
                    open_trade['exit_price'] = float(exit_premium)
                    open_trade['pnl'] = float(raw_pnl)
                    open_trade['pnl_pct'] = float((exit_premium - open_trade['entry_price']) / open_trade['entry_price'])
                    open_trade['capital_after_trade'] = float(capital)
                    trades.append(open_trade)
                    open_trade = None
            
            # Entry Logic (only if no open trade)
            if not open_trade:
                # Requested Windows (New York Time): 9:30-11:00 AM, 2:00-4:00 PM ET
                et_hour = ts_et.hour + ts_et.minute / 60.0
                
                in_window_1 = (9.5 <= et_hour <= 11.0)
                in_window_2 = (14.0 <= et_hour <= 16.0)
                
                if in_window_1 or in_window_2:
                    direction = None
                    entry_conf = 0.0
                    
                    p_cont = row['prob_cont']
                    p_rev = row['prob_rev']
                    
                    if p_cont > confidence_threshold and p_rev < 0.4:
                        direction = 'BULLISH'
                        entry_conf = p_cont
                    elif p_rev > confidence_threshold and p_cont < 0.4:
                        direction = 'BEARISH'
                        entry_conf = p_rev
                    
                    if direction:
                        # Select Strike
                        base_strike = round(price) 
                        if direction == 'BULLISH':
                            strike = base_strike + (strike_offset * strike_interval)
                            contract_type = 'CALL'
                        else:
                            strike = base_strike - (strike_offset * strike_interval)
                            contract_type = 'PUT'
                            
                        # Use Black-Scholes to price initial entry
                        bs_entry = calculate_black_scholes(
                            S=price, 
                            K=strike, 
                            T=time_to_expiry_years, 
                            r=risk_free_rate, 
                            sigma=current_iv, 
                            option_type=contract_type
                        )
                        
                        estimated_premium = bs_entry['price']
                        
                        # Position Sizing
                        risk_amount = capital * risk_per_trade_pct
                        contract_cost = estimated_premium * 100
                        
                        if contract_cost > 0 and capital >= contract_cost:
                            bet_size = capital * risk_per_trade_pct
                            num_contracts = int(bet_size // contract_cost)
                            
                            if num_contracts > 0:
                                cost = num_contracts * contract_cost
                                capital -= cost
                                
                                open_trade = {
                                    'entry_time': timestamp,
                                    'entry_price': float(estimated_premium),
                                    'current_premium': float(estimated_premium),
                                    'strike': float(strike),
                                    'type': contract_type,
                                    'underlying_entry_price': price,
                                    'underlying_last_price': price,
                                    'last_update': timestamp,
                                    'status': 'OPEN',
                                    'contracts': num_contracts,
                                    'margin_used': float(cost),
                                    'confidence': float(entry_conf),
                                    'pnl': 0.0,
                                    'pnl_pct': 0.0,
                                    'delta': bs_entry['delta'],
                                    'gamma': bs_entry['gamma'],
                                    'theta': bs_entry['theta'],
                                    'vega': bs_entry['vega']
                                }

            equity_curve.append({
                "timestamp": timestamp,
                "equity": capital + (open_trade['current_premium']*100*open_trade['contracts'] if open_trade else 0)
            })
            
        # Prepare Price Data for Frontend Chart
        price_data = df[['timestamp', 'Open', 'High', 'Low', 'Close', 'Volume']].to_dict('records')

        return {
            "equity_curve": equity_curve,
            "trades": trades,
            "final_equity": capital,
            "metrics": {
                "total_trades": len(trades),
                "win_rate": len([t for t in trades if t['pnl'] > 0]) / len(trades) if trades else 0,
                "total_pnl": capital - initial_capital
            },
            "price_data": price_data
        }
