from django.core.management.base import BaseCommand
from trading.services import TradingService
from market.models import Symbol
from market.services import MarketDataService
import time
import logging

logger = logging.getLogger(__name__)

class Command(BaseCommand):
    help = 'Runs the trading bot loop'

    def handle(self, *args, **options):
        self.stdout.write('Starting 0DTE Bot...')
        
        trading_service = TradingService()
        market_service = MarketDataService()
        
        while True:
            try:
                symbols = Symbol.objects.filter(is_active=True)
                
                for symbol in symbols:
                    self.stdout.write(f"Processing {symbol.name}...")
                    
                    # 1. Update Data (Simulated or Real)
                    # For real usage, we'd fetch here.
                    # market_service.fetch_ohlcv(symbol.name, interval='5m')
                    
                    # 2. Run Prediction & Signal Gen
                    result = trading_service.process_live_prediction(symbol.name, '5m')
                    
                    if result:
                         if 'message' in result:
                             self.stdout.write(f"  > {result['message']}")
                         else:
                             sig = result['signal']
                             self.stdout.write(self.style.SUCCESS(f"  > NEW SIGNAL: {sig.direction} {sig.symbol.name} ({sig.confidence:.2f})"))
                    else:
                        self.stdout.write("  > No signal.")
                        
                self.stdout.write("Sleeping 60s...")
                time.sleep(60)
                
            except KeyboardInterrupt:
                self.stdout.write('Stopping Bot...')
                break
            except Exception as e:
                self.stdout.write(self.style.ERROR(f"Error: {e}"))
                time.sleep(10)
