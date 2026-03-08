from rest_framework import views, status
from rest_framework.response import Response
from .services import BacktestEngine
from datetime import datetime

class RunBacktestView(views.APIView):
    def post(self, request):
        symbol = request.data.get('symbol')
        timeframe = request.data.get('timeframe')
        start_date = request.data.get('start_date')
        end_date = request.data.get('end_date')
        initial_capital = request.data.get('initial_capital', 10000.0)
        
        if not symbol or not timeframe:
            return Response({"error": "Symbol and timeframe required"}, status=status.HTTP_400_BAD_REQUEST)
            
        try:
            # Parse dates if provided string, BacktestEngine expects datetime or None? 
            # Django filtering handles strings fine usually, but let's be safe.
            # MarketData filter uses standard django field lookup so YYYY-MM-DD string is fine.
            
            engine = BacktestEngine()
            results = engine.run_backtest(
                symbol, 
                timeframe, 
                start_date=start_date, 
                end_date=end_date, 
                initial_capital=float(initial_capital),
                risk_per_trade_pct=float(request.data.get('risk_per_trade', 20)) / 100,
                tp_percent=float(request.data.get('tp_percent', 100)) / 100,
                sl_percent=float(request.data.get('sl_percent', 20)) / 100,
                confidence_threshold=float(request.data.get('confidence', 0.60)),
                strike_offset=int(request.data.get('strike_offset', 0))
            )
            
            if "error" in results:
                return Response(results, status=status.HTTP_400_BAD_REQUEST)
                
            return Response(results)

        except Exception as e:
            return Response({"error": str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
