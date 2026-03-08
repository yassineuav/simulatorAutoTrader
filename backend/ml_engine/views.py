from rest_framework import viewsets, status, views
from rest_framework.response import Response
from .models import MLModel
from .serializers import MLModelSerializer
from .services import ModelTrainer, PredictionService

class MLModelViewSet(viewsets.ModelViewSet):
    queryset = MLModel.objects.all().order_by('-created_at')
    serializer_class = MLModelSerializer

class TrainModelView(views.APIView):
    def post(self, request):
        symbol = request.data.get('symbol')
        timeframe = request.data.get('timeframe')
        
        if not symbol or not timeframe:
            return Response({"error": "Symbol and timeframe required"}, status=status.HTTP_400_BAD_REQUEST)
        
        try:
            trainer = ModelTrainer()
            metrics = trainer.train_models(symbol, timeframe)
            return Response(metrics)
        except ValueError as e:
            return Response({"error": str(e)}, status=status.HTTP_400_BAD_REQUEST)
        except Exception as e:
            return Response({"error": f"Internal Server Error: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

class PredictionView(views.APIView):
    def get(self, request, symbol, timeframe):
        try:
            cont_id = request.query_params.get('cont_model_id')
            rev_id = request.query_params.get('rev_model_id')
            service = PredictionService()
            prediction = service.predict_next_move(symbol, timeframe, cont_model_id=cont_id, rev_model_id=rev_id)
            if prediction:
                return Response(prediction)
            else:
                return Response({"message": "No prediction available"}, status=status.HTTP_404_NOT_FOUND)
        except Exception as e:
            return Response({"error": str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
