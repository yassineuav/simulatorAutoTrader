from django.core.management.base import BaseCommand
from market.models import Symbol, MarketData
from trading.models import Signal, Trade
from django.utils import timezone
from datetime import timedelta
import random
import decimal

class Command(BaseCommand):
    help = 'Seeds the database with initial test data'

    def handle(self, *args, **options):
        self.stdout.write('Seeding data...')
        
        # 1. Symbols
        spy, _ = Symbol.objects.get_or_create(name='SPY', defaults={'is_active': True, 'sector': 'ETF', 'currency': 'USD'})
        qqq, _ = Symbol.objects.get_or_create(name='QQQ', defaults={'is_active': True, 'sector': 'ETF', 'currency': 'USD'})
        iwm, _ = Symbol.objects.get_or_create(name='IWM', defaults={'is_active': True, 'sector': 'ETF', 'currency': 'USD'})
        
        symbols = [spy, qqq, iwm]
        
        # 2. Market Data (Last 2 days, 5m intervals)
        self.stdout.write('Generating Market Data...')
        now = timezone.now()
        
        for sym in symbols:
            current_price = 500.0 if sym.name == 'SPY' else 400.0 if sym.name == 'QQQ' else 200.0
            
            # Check if data exists to avoid duplication errors on multiple runs without flush
            if MarketData.objects.filter(symbol=sym).exists():
                continue

            data_points = []
            for i in range(100): # 100 5m candles
                time = now - timedelta(minutes=5 * (100 - i))
                
                open_p = current_price
                high = open_p + random.uniform(0, 2)
                low = open_p - random.uniform(0, 2)
                close = (high + low) / 2
                volume = int(random.uniform(1000, 50000))
                
                data_points.append(MarketData(
                    symbol=sym,
                    timeframe='5m',
                    timestamp=time,
                    open=decimal.Decimal(f"{open_p:.2f}"),
                    high=decimal.Decimal(f"{high:.2f}"),
                    low=decimal.Decimal(f"{low:.2f}"),
                    close=decimal.Decimal(f"{close:.2f}"),
                    volume=volume
                ))
                
                current_price = float(close) 
            
            MarketData.objects.bulk_create(data_points, ignore_conflicts=True)

        # 3. Signals (Some recent ones)
        self.stdout.write('Generating Signals...')
        if not Signal.objects.exists():
            for i in range(10):
                sym = random.choice(symbols)
                direction = random.choice(['BULLISH', 'BEARISH'])
                Signal.objects.create(
                    symbol=sym,
                    timestamp=now - timedelta(minutes=random.randint(5, 300)),
                    direction=direction,
                    confidence=decimal.Decimal(random.uniform(0.65, 0.95)),
                    predicted_move=decimal.Decimal(random.uniform(0.1, 0.5)),
                    status='PROCESSED'
                )

        self.stdout.write(self.style.SUCCESS('Successfully seeded database!'))
