import os
import logging
from alpaca.trading.client import TradingClient
from alpaca.trading.requests import MarketOrderRequest, GetOrdersRequest
from alpaca.trading.enums import OrderSide, TimeInForce, QueryOrderStatus

logger = logging.getLogger(__name__)

class AlpacaService:
    _client = None

    def __init__(self):
        self.api_key = os.getenv("ALPACA_API_KEY")
        self.secret_key = os.getenv("ALPACA_SECRET_KEY")
        self.paper = os.getenv("ALPACA_PAPER", "True").lower() in ('true', '1', 't')
        
        if not self.api_key or not self.secret_key:
            logger.warning("Alpaca API keys not found in environment variables.")
            self.client = None
            return

        if AlpacaService._client is None:
            try:
                # Initialize singleton client
                AlpacaService._client = TradingClient(self.api_key, self.secret_key, paper=self.paper)
                logger.info("Alpaca TradingClient initialized successfully (Singleton)")
            except Exception as e:
                logger.error(f"Failed to initialize Alpaca TradingClient: {e}")
                AlpacaService._client = None
        
        self.client = AlpacaService._client

    def get_account(self):
        """Fetch basic account details (equity, buying power)."""
        if not self.client:
            return None
            
        try:
            account = self.client.get_account()
            return {
                "id": account.id,
                "account_number": account.account_number,
                "status": account.status,
                "currency": account.currency,
                "buying_power": str(account.buying_power),
                "regt_buying_power": str(account.regt_buying_power),
                "daytrading_buying_power": str(account.daytrading_buying_power),
                "non_marginable_buying_power": str(account.non_marginable_buying_power),
                "cash": str(account.cash),
                "portfolio_value": str(account.portfolio_value),
                "equity": str(account.equity),
                "last_equity": str(account.last_equity),
                "multiplier": str(account.multiplier),
                "daytrade_count": account.daytrade_count,
            }
        except Exception as e:
            logger.error(f"Error fetching Alpaca account: {e}")
            return None
            
    def get_history(self, limit=50):
        """Fetch recent closed orders."""
        if not self.client:
            return []
            
        try:
            req = GetOrdersRequest(
                status=QueryOrderStatus.ALL,
                limit=limit,
                nested=True
            )
            orders = self.client.get_orders(filter=req)
            
            history = []
            for o in orders:
                history.append({
                    "id": str(o.id),
                    "client_order_id": o.client_order_id,
                    "created_at": o.created_at.isoformat() if o.created_at else None,
                    "filled_at": o.filled_at.isoformat() if o.filled_at else None,
                    "symbol": o.symbol,
                    "qty": str(o.qty) if o.qty else "0",
                    "filled_qty": str(o.filled_qty) if o.filled_qty else "0",
                    "type": o.order_type.value if o.order_type else None,
                    "side": o.side.value if o.side else None,
                    "status": o.status.value if o.status else None,
                    "filled_avg_price": str(o.filled_avg_price) if o.filled_avg_price else None,
                })
            return history
        except Exception as e:
            logger.error(f"Error fetching Alpaca order history: {e}")
            return []
            
    def submit_option_order(self, option_symbol: str, qty: int, side: str = 'BUY'):
        """Submit a market order for an option contract."""
        if not self.client:
            return None
            
        try:
            order_side = OrderSide.BUY if side.upper() == 'BUY' else OrderSide.SELL
            
            req = MarketOrderRequest(
                symbol=option_symbol,
                qty=qty,
                side=order_side,
                time_in_force=TimeInForce.DAY
            )
            order = self.client.submit_order(order_data=req)
            return {
                "id": str(order.id),
                "status": order.status.value if order.status else None,
                "symbol": order.symbol
            }
        except Exception as e:
            logger.error(f"Error submitting Alpaca option order: {e}")
            return None

    def close_position(self, option_symbol: str):
        """Close an open position."""
        if not self.client:
            return None
            
        try:
            order = self.client.close_position(option_symbol)
            return {
                 "id": str(order.id),
                 "status": order.status.value,
                 "symbol": order.symbol
            }
        except Exception as e:
            logger.error(f"Error closing Alpaca position {option_symbol}: {e}")
            return None

    def get_positions(self):
        """Fetch all open positions."""
        if not self.client:
            return []
            
        try:
            positions = self.client.get_all_positions()
            return [{
                "symbol": p.symbol,
                "qty": str(p.qty),
                "avg_entry_price": str(p.avg_entry_price),
                "market_value": str(p.market_value),
                "cost_basis": str(p.cost_basis),
                "current_price": str(p.current_price),
                "unrealized_pl": str(p.unrealized_pl),
                "unrealized_plpc": str(p.unrealized_plpc),
                "unrealized_intraday_pl": str(p.unrealized_intraday_pl),
                "unrealized_intraday_plpc": str(p.unrealized_intraday_plpc),
                "side": p.side,
            } for p in positions]
        except Exception as e:
            logger.error(f"Error fetching Alpaca positions: {e}")
            return []
