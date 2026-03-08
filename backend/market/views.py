from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.response import Response
from .models import Symbol, MarketData
from .services import MarketDataService
from .serializers import SymbolSerializer, MarketDataSerializer # Need to create these
import pandas as pd

class SymbolViewSet(viewsets.ModelViewSet):
    queryset = Symbol.objects.all()
    serializer_class = SymbolSerializer

class MarketDataViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = MarketData.objects.all()
    serializer_class = MarketDataSerializer
    
    @action(detail=False, methods=['post'])
    def fetch(self, request):
        symbol_name = request.data.get('symbol')
        interval = request.data.get('interval', '5m')
        period = request.data.get('period', '5d')
        
        if not symbol_name:
            return Response({"error": "Symbol required"}, status=status.HTTP_400_BAD_REQUEST)
            
        try:
            service = MarketDataService()
            data = service.fetch_ohlcv(symbol_name, interval, period)
            return Response({"message": f"Fetched {len(data)} records for {symbol_name}"})
        except Exception as e:
            return Response({"error": str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    @action(detail=False, methods=['get'])
    def chart(self, request):
        symbol_name = request.query_params.get('symbol', 'SPY')
        interval = request.query_params.get('interval', '5m')
        
        try:
            service = MarketDataService()
            # Ensure we have fresh data
            service.fetch_ohlcv(symbol_name, interval, period='5d')
            
            # Fetch from DB to get the most complete set
            symbol = Symbol.objects.get(name=symbol_name)
            data = MarketData.objects.filter(
                symbol=symbol, 
                timeframe=interval
            ).order_by('timestamp')
            
            chart_data = []
            for item in data:
                chart_data.append({
                    'time': int(item.timestamp.timestamp()),
                    'open': float(item.open),
                    'high': float(item.high),
                    'low': float(item.low),
                    'close': float(item.close)
                })
            return Response(chart_data)
        except Symbol.DoesNotExist:
             return Response({"error": "Symbol not found"}, status=status.HTTP_404_NOT_FOUND)
        except Exception as e:
            return Response({"error": str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
