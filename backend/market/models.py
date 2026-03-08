from django.db import models
from core.models import TimeStampedModel

class Symbol(TimeStampedModel):
    name = models.CharField(max_length=20, unique=True)
    is_active = models.BooleanField(default=True)
    sector = models.CharField(max_length=100, blank=True, null=True)
    currency = models.CharField(max_length=10, default='USD')

    def __str__(self):
        return self.name

class MarketData(TimeStampedModel):
    symbol = models.ForeignKey(Symbol, on_delete=models.CASCADE, related_name='market_data')
    timeframe = models.CharField(max_length=10)  # 1m, 5m, 15m, 30m, 1h, 4h, 1d
    timestamp = models.DateTimeField()
    open = models.DecimalField(max_digits=20, decimal_places=6)
    high = models.DecimalField(max_digits=20, decimal_places=6)
    low = models.DecimalField(max_digits=20, decimal_places=6)
    close = models.DecimalField(max_digits=20, decimal_places=6)
    volume = models.BigIntegerField()

    class Meta:
        indexes = [
            models.Index(fields=['symbol', 'timeframe', 'timestamp']),
        ]
        unique_together = ('symbol', 'timeframe', 'timestamp')
        ordering = ['timestamp']
