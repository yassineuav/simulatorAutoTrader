import sys
import os
import django
from unittest.mock import MagicMock

# Setup Django
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BASE_DIR)
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
django.setup()

from trading.bot import run_live_bot
from trading.bot_state import BOT_STATE

def test_sync():
    print("Testing Bot Position Sync...")
    
    # Mock Alpaca Service
    mock_alpaca = MagicMock()
    mock_alpaca.get_positions.return_value = [
        {
            'symbol': 'SPY231215C00450000',
            'qty': '10',
            'lastday_price': '450.00',
            'unrealized_plpc': '0.05'
        }
    ]
    
    # Mock other services to avoid actual API calls
    import trading.bot
    trading.bot.AlpacaService = MagicMock(return_value=mock_alpaca)
    trading.bot.MarketDataService = MagicMock()
    trading.bot.PredictionService = MagicMock()
    trading.bot.Symbol = MagicMock()
    
    # Configure bot to stop immediately after one loop or sync
    BOT_STATE['is_running'] = True
    config = {
        'symbol': 'SPY',
        'tp_pct': 0.2,
        'sl_pct': 0.1,
        'prediction_interval': '1s'
    }
    
    # We'll run it in a way that it exits or we just check the state after sync
    # Since run_live_bot has a while loop, we'll need to trigger a stop
    
    def stop_bot():
        import time
        time.sleep(2)
        BOT_STATE['is_running'] = False
        print("Stopping bot...")

    import threading
    t = threading.Thread(target=stop_bot)
    t.start()
    
    print("Running bot loop...")
    run_live_bot(config)
    
    print("Final BOT_STATE positions:", BOT_STATE['open_positions'])
    
    if 'SPY' in BOT_STATE['open_positions']:
        pos = BOT_STATE['open_positions']['SPY']
        print(f"SUCCESS: Found synced position: {pos}")
        assert pos['symbol'] == 'SPY231215C00450000'
        assert pos['qty'] == 10
    else:
        print("FAILURE: Position not synced")

if __name__ == "__main__":
    test_sync()
