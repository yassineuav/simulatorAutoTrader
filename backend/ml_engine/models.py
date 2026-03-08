from django.db import models
from core.models import TimeStampedModel
from market.models import Symbol

class MLModel(TimeStampedModel):
    MODEL_TYPES = (
        ('CONTINUATION', 'Continuation'),
        ('REVERSAL', 'Reversal'),
    )
    
    symbol = models.ForeignKey(Symbol, on_delete=models.CASCADE, related_name='models')
    timeframe = models.CharField(max_length=10) # 1m, 5m, etc.
    model_type = models.CharField(max_length=20, choices=MODEL_TYPES)
    model_path = models.CharField(max_length=255) # Path to .pkl file
    
    # Metrics
    accuracy = models.FloatField(null=True, blank=True)
    precision = models.FloatField(null=True, blank=True)
    recall = models.FloatField(null=True, blank=True)
    auc_score = models.FloatField(null=True, blank=True)
    
    is_active = models.BooleanField(default=True)
    
    def __str__(self):
        return f"{self.symbol.name} - {self.timeframe} - {self.model_type} ({self.created_at.strftime('%Y-%m-%d')})"
