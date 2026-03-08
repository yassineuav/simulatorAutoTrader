from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import MLModelViewSet, TrainModelView, PredictionView

router = DefaultRouter()
router.register(r'models', MLModelViewSet)

urlpatterns = [
    path('', include(router.urls)),
    path('train/', TrainModelView.as_view(), name='train-model'),
    path('predict/<str:symbol>/<str:timeframe>/', PredictionView.as_view(), name='predict'),
]
