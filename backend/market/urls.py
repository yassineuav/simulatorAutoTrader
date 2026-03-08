from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import SymbolViewSet, MarketDataViewSet

router = DefaultRouter()
router.register(r'symbols', SymbolViewSet)
router.register(r'data', MarketDataViewSet)

urlpatterns = [
    path('', include(router.urls)),
]
