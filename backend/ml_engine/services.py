import pandas as pd
import numpy as np
import xgboost as xgb
from sklearn.model_selection import train_test_split
from sklearn.metrics import accuracy_score, precision_score, recall_score, roc_auc_score
from django.conf import settings
import joblib
import os
from datetime import datetime
from market.models import MarketData, Symbol
from .models import MLModel
from .feature_engineering import FeatureEngineer
import logging

logger = logging.getLogger(__name__)

class ModelTrainer:
    def __init__(self):
        self.feature_engineer = FeatureEngineer()
        self.models_dir = os.path.join(settings.BASE_DIR, 'ml_models_storage')
        os.makedirs(self.models_dir, exist_ok=True)

    def train_models(self, symbol_name, timeframe, lookahead=5, threshold=0.002):
        """
        Trains both Continuation and Reversal models for a given symbol and timeframe.
        threshold: 0.2% price move target
        """
        logger.info(f"Starting training for {symbol_name} {timeframe}")
        
        # 1. Fetch Data
        qs = MarketData.objects.filter(
            symbol__name=symbol_name, 
            timeframe=timeframe
        ).order_by('timestamp')
        
        if not qs.exists():
            logger.info(f"No data found for {symbol_name} {timeframe}. Attempting to fetch...")
            from market.services import MarketDataService
            # yfinance max periods: 1m=7d, 5m/15m/etc=60d
            fetch_period = '7d' if timeframe == '1m' else '60d'
            
            try:
                MarketDataService.fetch_ohlcv(symbol_name, interval=timeframe, period=fetch_period)
                qs = MarketData.objects.filter(
                    symbol__name=symbol_name, 
                    timeframe=timeframe
                ).order_by('timestamp')
                
                if not qs.exists():
                    raise ValueError(f"No data found for {symbol_name} {timeframe} even after fetching attempt.")
            except Exception as e:
                logger.error(f"Auto-fetch failed: {str(e)}")
                raise ValueError(f"No data found for {symbol_name} {timeframe} and fetch failed: {str(e)}")
            
        df = pd.DataFrame(list(qs.values()))
        # Convert decimal to float
        for col in ['open', 'high', 'low', 'close', 'volume']:
            df[col] = df[col].astype(float)
            
        # Rename columns to Title Case for FeatureEngineer
        df.rename(columns={
            'open': 'Open', 
            'high': 'High', 
            'low': 'Low', 
            'close': 'Close', 
            'volume': 'Volume'
        }, inplace=True)

        # 2. Feature Engineering
        df = self.feature_engineer.add_features(df)
        
        # 3. Create Targets
        # Model A: Continuation (Bullish) - Price goes up by threshold in N candles
        df['future_close'] = df['Close'].shift(-lookahead)
        df['target_continuation'] = (df['future_close'] > df['Close'] * (1 + threshold)).astype(int)
        
        # Model B: Reversal (Bearish/Mean Reversion) - Price goes down (simplified for now to just be bearish move)
        # Real reversal logic would be "Price made a new high but closed lower", etc. 
        # For simplicity in this v1, let's treat Model B as Bearish prediction.
        df['target_reversal'] = (df['future_close'] < df['Close'] * (1 - threshold)).astype(int)
        
        df.dropna(inplace=True)
        
        feature_cols = [c for c in df.columns if c not in [
            'id', 'symbol_id', 'timestamp', 'created_at', 'updated_at', 
            'future_close', 'target_continuation', 'target_reversal', 'timeframe'
        ]]
        
        X = df[feature_cols]
        
        # Train Continuation Model
        metrics_cont = self._train_single_model(
            X, df['target_continuation'], symbol_name, timeframe, 'CONTINUATION'
        )
        
        # Train Reversal Model
        metrics_reversal = self._train_single_model(
            X, df['target_reversal'], symbol_name, timeframe, 'REVERSAL'
        )
        
        return {
            'continuation': metrics_cont,
            'reversal': metrics_reversal
        }

    def _train_single_model(self, X, y, symbol_name, timeframe, model_type):
        # Time-series split (no random shuffle)
        split_idx = int(len(X) * 0.8)
        X_train, X_test = X.iloc[:split_idx], X.iloc[split_idx:]
        y_train, y_test = y.iloc[:split_idx], y.iloc[split_idx:]
        
        # Final XGBoost safeguard: Replace inf and drop NaNs that might have slipped through
        X_train = X_train.replace([np.inf, -np.inf], np.nan).dropna()
        y_train = y_train.loc[X_train.index]
        X_test = X_test.replace([np.inf, -np.inf], np.nan).dropna()
        y_test = y_test.loc[X_test.index]
        
        if X_train.empty or X_test.empty:
            raise ValueError(f"Training or test set is empty for {symbol_name} {model_type} after sanitization.")

        # XGBoost Classifier
        model = xgb.XGBClassifier(
            n_estimators=100, 
            learning_rate=0.1, 
            max_depth=5, 
            eval_metric='logloss'
        )
        model.fit(X_train, y_train)
        
        # Evaluate
        preds = model.predict(X_test)
        proba = model.predict_proba(X_test)[:, 1]
        
        acc = accuracy_score(y_test, preds)
        prec = precision_score(y_test, preds, zero_division=0)
        rec = recall_score(y_test, preds, zero_division=0)
        try:
            auc = roc_auc_score(y_test, proba)
        except ValueError:
            auc = 0.5
            
        # Sanitize metrics to avoid JSON errors (NaN)
        metrics = {
            'accuracy': acc,
            'precision': prec,
            'recall': rec,
            'auc': auc
        }
        
        for k, v in metrics.items():
            if np.isnan(v):
                metrics[k] = 0.0
                
        acc = metrics['accuracy']
        prec = metrics['precision']
        rec = metrics['recall']
        auc = metrics['auc']

        # Save Model
        timestamp_str = datetime.now().strftime("%Y_%m_%d_%H_%M")
        filename = f"{symbol_name}_{timeframe}_{model_type}_{timestamp_str}.pkl"
        filepath = os.path.join(self.models_dir, filename)
        joblib.dump(model, filepath)
        
        # Save Registry
        symbol_obj = Symbol.objects.get(name=symbol_name)
        
        # Deactivate old models of same type
        MLModel.objects.filter(
            symbol=symbol_obj, 
            timeframe=timeframe, 
            model_type=model_type
        ).update(is_active=False)
        
        ml_model = MLModel.objects.create(
            symbol=symbol_obj,
            timeframe=timeframe,
            model_type=model_type,
            model_path=filepath,
            accuracy=acc,
            precision=prec,
            recall=rec,
            auc_score=auc,
            is_active=True
        )
        
        return {
            'model_id': ml_model.id,
            'accuracy': acc,
            'precision': prec,
            'recall': rec,
            'auc': auc
        }

class PredictionService:
    _model_cache = {}

    def __init__(self):
        self.feature_engineer = FeatureEngineer()

    def _get_model(self, model_path):
        """Loads model from disk or cache."""
        if model_path not in PredictionService._model_cache:
            try:
                logger.info(f"Loading model into cache: {model_path}")
                PredictionService._model_cache[model_path] = joblib.load(model_path)
            except Exception as e:
                logger.error(f"Failed to load model from {model_path}: {e}")
                return None
        return PredictionService._model_cache[model_path]

    def predict_next_move(self, symbol_name, timeframe, cont_model_id=None, rev_model_id=None):
        """
        Generates prediction for the next candle using the specified or latest models.
        """
        # 1. Get Models
        symbol = Symbol.objects.get(name=symbol_name)
        
        if cont_model_id:
            cont_model_record = MLModel.objects.filter(id=cont_model_id).first()
        else:
            cont_model_record = MLModel.objects.filter(
                symbol=symbol, timeframe=timeframe, model_type='CONTINUATION', is_active=True
            ).last()
        
        if rev_model_id:
            rev_model_record = MLModel.objects.filter(id=rev_model_id).first()
        else:
            rev_model_record = MLModel.objects.filter(
                symbol=symbol, timeframe=timeframe, model_type='REVERSAL', is_active=True
            ).last()
        
        if not cont_model_record or not rev_model_record:
            logger.warning(f"Required models not found for {symbol_name} {timeframe}")
            return None

        # 2. Get Data (need enough history for features)
        # Fetch last 200 candles to verify feature calculation
        qs = MarketData.objects.filter(
            symbol=symbol, timeframe=timeframe
        ).order_by('-timestamp')[:300]
        
        if not qs.exists():
            return None
            
        data = list(qs.values())
        data.reverse() # Chronological order
        df = pd.DataFrame(data)
        
        # Convert decimal to float
        for col in ['open', 'high', 'low', 'close', 'volume']:
            df[col] = df[col].astype(float)
            
        df.rename(columns={
            'open': 'Open', 
            'high': 'High', 
            'low': 'Low', 
            'close': 'Close', 
            'volume': 'Volume'
        }, inplace=True)
        
        # 3. Features
        df = self.feature_engineer.add_features(df)
        
        if df.empty:
            return None
            
        # Get latest row
        latest_row = df.iloc[[-1]] 
        
        # Prepare features X
        feature_cols = [c for c in df.columns if c not in [
            'id', 'symbol_id', 'timestamp', 'created_at', 'updated_at', 
            'future_close', 'target_continuation', 'target_reversal', 'timeframe'
        ]]
        
        # Ensure feature columns match model training time
        # In production, we should save feature list with model metadata
        
        X = latest_row[feature_cols] # This might fail if columns mismatch training.
        # For MVP, we assume feature engineering is deterministic and same version.

        # 4. Load Models & Predict
        try:
            cont_model = self._get_model(cont_model_record.model_path)
            rev_model = self._get_model(rev_model_record.model_path)
            
            if not cont_model or not rev_model:
                logger.error("Could not load models for prediction.")
                return None
            
            # Predict Probabilities
            prob_continuation = cont_model.predict_proba(X)[0][1] # Prob of Class 1 (Bull/Continuation)
            prob_reversal = rev_model.predict_proba(X)[0][1] # Prob of Class 1 (Bear/Reversal)
            
            # ensemble logic (simplified)
            # If Continuation > 0.6 -> Bullish
            # If Reversal > 0.6 -> Bearish
            # If both high -> Conflict (Neutral)
            
            prob_neutral = max(0, 1.0 - prob_continuation - prob_reversal)
            
            # Real strike calculation using OptionEngine
            from trading.services import OptionEngine
            current_price = float(latest_row['Close'].values[0])
            
            # Get real strikes for UI display
            bull_opt = OptionEngine.select_best_option(symbol_name, current_price, "BULLISH")
            bear_opt = OptionEngine.select_best_option(symbol_name, current_price, "BEARISH")
            
            strike_call = float(bull_opt['strike']) if bull_opt else round(current_price + 1.0, 2)
            strike_put = float(bear_opt['strike']) if bear_opt else round(current_price - 1.0, 2)
            
            direction = "NEUTRAL"
            confidence = 0.0
            
            if prob_continuation > 0.6 and prob_reversal < 0.4:
                direction = "BULLISH"
                confidence = prob_continuation
            elif prob_reversal > 0.6 and prob_continuation < 0.4:
                direction = "BEARISH"
                confidence = prob_reversal

            return {
                "symbol": symbol_name,
                "timestamp": latest_row['timestamp'].values[0] if 'timestamp' in latest_row else datetime.now(),
                "direction": direction,
                "confidence": float(confidence),
                "prob_continuation": float(prob_continuation),
                "prob_reversal": float(prob_reversal),
                "prob_neutral": float(prob_neutral),
                "strike_call": strike_call,
                "strike_put": strike_put,
                "close_price": current_price
            }
            
        except Exception as e:
            logger.error(f"Prediction error for {symbol_name}: {e}")
            return None
