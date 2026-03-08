from django.db import models
from core.models import TimeStampedModel
from market.models import Symbol

class Signal(TimeStampedModel):
    DIRECTION_CHOICES = (
        ('BULLISH', 'Bullish'),
        ('BEARISH', 'Bearish'),
        ('NEUTRAL', 'Neutral'),
        ('EXIT', 'Exit'),
    )
    STATUS_CHOICES = (
        ('NEW', 'New'),
        ('PROCESSED', 'Processed'),
        ('EXPIRED', 'Expired'),
        ('REJECTED', 'Rejected'),
    )
    
    symbol = models.ForeignKey(Symbol, on_delete=models.CASCADE)
    timestamp = models.DateTimeField()
    timeframe = models.CharField(max_length=10, default='5m')
    direction = models.CharField(max_length=10, choices=DIRECTION_CHOICES)
    confidence = models.FloatField()
    # Probability Details
    prob_bullish = models.FloatField(default=0.0)
    prob_bearish = models.FloatField(default=0.0)
    prob_neutral = models.FloatField(default=0.0)
    
    # Option Selection details
    recommended_strike = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    strike_call = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    strike_put = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    recommended_expiry = models.DateField(null=True, blank=True)
    
    status = models.CharField(max_length=15, choices=STATUS_CHOICES, default='NEW')
    
    def __str__(self):
        return f"{self.symbol} {self.timeframe} {self.direction} ({self.confidence:.2f})"

class Trade(TimeStampedModel):
    STATUS_CHOICES = (
        ('OPEN', 'Open'),
        ('CLOSED', 'Closed'),
    )
    
    signal = models.ForeignKey(Signal, on_delete=models.SET_NULL, null=True, blank=True)
    symbol = models.ForeignKey(Symbol, on_delete=models.CASCADE)
    
    # Option Details
    asset_type = models.CharField(max_length=10, default='OPTION') # OPTION or STOCK
    option_symbol = models.CharField(max_length=50, null=True, blank=True) # e.g. SPY230515C00400000
    strike = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    expiry = models.DateField(null=True, blank=True)
    contract_type = models.CharField(max_length=4, choices=[('CALL', 'Call'), ('PUT', 'Put')], null=True, blank=True)
    
    # Entry
    entry_time = models.DateTimeField()
    entry_price = models.DecimalField(max_digits=10, decimal_places=4) # Premium paid
    quantity = models.IntegerField()
    
    # Exit
    exit_time = models.DateTimeField(null=True, blank=True)
    exit_price = models.DecimalField(max_digits=10, decimal_places=4, null=True, blank=True)
    exit_reason = models.CharField(max_length=50, null=True, blank=True) # TP, SL, EXPIRED
    
    # PnL
    pnl = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    pnl_percent = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default='OPEN')
    
    # Analysis
    achieved_2x = models.BooleanField(default=False)
    
    def __str__(self):
        return f"{self.option_symbol or self.symbol.name} ({self.status}) PnL: {self.pnl}"
