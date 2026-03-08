import yfinance as yf
import pandas as pd
from datetime import datetime, timedelta
from django.utils import timezone
from .models import Symbol, MarketData
import logging

logger = logging.getLogger(__name__)

class MarketDataService:
    @staticmethod
    def fetch_ohlcv(symbol_name: str, interval: str = '5m', period: str = '5d'):
        """
        Fetches OHLCV data from yfinance and saves it to the database.
        """
        try:
            # yfinance intervals: 1m, 2m, 5m, 15m, 30m, 60m, 90m, 1h, 1d, 5d, 1wk, 1mo, 3mo
            # Map our intervals if necessary. 
            # 4h is not directly supported by yf, 1h is.
            
            ticker = yf.Ticker(symbol_name)
            df = ticker.history(period=period, interval=interval)
            
            if df.empty:
                logger.warning(f"No data found for {symbol_name} with interval {interval}")
                return []

            symbol, _ = Symbol.objects.get_or_create(name=symbol_name)
            
            market_data_instances = []
            
            for timestamp, row in df.iterrows():
                # Ensure timestamp is a pydatetime and timezone aware
                if hasattr(timestamp, 'to_pydatetime'):
                    timestamp = timestamp.to_pydatetime()
                
                if timestamp.tzinfo is None:
                     timestamp = timezone.make_aware(timestamp)

                market_data = MarketData(
                    symbol=symbol,
                    timeframe=interval,
                    timestamp=timestamp,
                    open=row['Open'],
                    high=row['High'],
                    low=row['Low'],
                    close=row['Close'],
                    volume=row['Volume']
                )
                market_data_instances.append(market_data)
            
            # Bulk create with ignore conflicts to avoid duplicates
            MarketData.objects.bulk_create(
                market_data_instances, 
                ignore_conflicts=True,
                batch_size=1000
            )
            
            logger.info(f"Successfully fetched and saved {len(market_data_instances)} records for {symbol_name}")
            return market_data_instances

        except Exception as e:
            logger.error(f"Error fetching data for {symbol_name}: {str(e)}")
            raise e
