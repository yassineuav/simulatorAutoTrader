from rest_framework import viewsets, views
from rest_framework.response import Response
from .models import Signal, Trade
from .serializers import SignalSerializer, TradeSerializer
from .alpaca_client import AlpacaService
import threading
from .bot import run_live_bot
from .bot_state import BOT_STATE

class SignalViewSet(viewsets.ModelViewSet):
    queryset = Signal.objects.all().order_by('-timestamp')
    serializer_class = SignalSerializer

class TradeViewSet(viewsets.ModelViewSet):
    queryset = Trade.objects.all().order_by('-entry_time')
    serializer_class = TradeSerializer

class AlpacaAccountView(views.APIView):
    def get(self, request):
        service = AlpacaService()
        account = service.get_account()
        if account:
            return Response(account)
        return Response({"error": "Failed to fetch Alpaca account"}, status=500)

class AlpacaHistoryView(views.APIView):
    def get(self, request):
        service = AlpacaService()
        history = service.get_history()
        return Response(history)

class AlpacaPositionsView(views.APIView):
    def get(self, request):
        service = AlpacaService()
        positions = service.get_positions()
        return Response(positions)



class BotControlView(views.APIView):
    def post(self, request):
        action = request.data.get('action')
        
        if action == 'start':
            if BOT_STATE['is_running']:
                return Response({"error": "Bot is already running"}, status=400)
                
            config = request.data.get('config', {})
            BOT_STATE['is_running'] = True
            BOT_STATE['config'] = config
            
            # Start background threading
            t = threading.Thread(target=run_live_bot, args=(config,))
            t.daemon = True # Exit if Django stops
            t.start()
            BOT_STATE['active_thread'] = t
            
            return Response({"status": "Bot started", "config": config})
            
        elif action == 'stop':
            if not BOT_STATE['is_running']:
                 return Response({"error": "Bot is not running"}, status=400)
                 
            BOT_STATE['is_running'] = False
            # Thread will check this state and exit gracefully
            return Response({"status": "Bot stopping"})
            
        return Response({"error": "Invalid action"}, status=400)

class BotStatusView(views.APIView):
    def get(self, request):
        return Response({
            "is_running": BOT_STATE["is_running"],
            "config": BOT_STATE["config"],
            "open_positions": BOT_STATE["open_positions"]
        })

