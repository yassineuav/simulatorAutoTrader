from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    SignalViewSet, TradeViewSet, 
    AlpacaAccountView, AlpacaHistoryView, AlpacaPositionsView,
    BotControlView, BotStatusView
)

router = DefaultRouter()
router.register(r'signals', SignalViewSet)
router.register(r'trades', TradeViewSet)

urlpatterns = [
    path('alpaca/account/', AlpacaAccountView.as_view(), name='alpaca_account'),
    path('alpaca/history/', AlpacaHistoryView.as_view(), name='alpaca_history'),
    path('alpaca/positions/', AlpacaPositionsView.as_view(), name='alpaca_positions'),
    path('bot/control/', BotControlView.as_view(), name='bot_control'),
    path('bot/status/', BotStatusView.as_view(), name='bot_status'),
    path('', include(router.urls)),
]
