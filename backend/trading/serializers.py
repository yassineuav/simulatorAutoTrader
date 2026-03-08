from rest_framework import serializers
from .models import Signal, Trade

class SignalSerializer(serializers.ModelSerializer):
    symbol_name = serializers.ReadOnlyField(source='symbol.name')

    class Meta:
        model = Signal
        fields = ['id', 'symbol', 'symbol_name', 'timestamp', 'direction', 'confidence', 
                  'prob_bullish', 'prob_bearish', 'prob_neutral', 'strike_call', 'strike_put',
                  'recommended_strike', 'status', 'created_at', 'updated_at']

class TradeSerializer(serializers.ModelSerializer):
    class Meta:
        model = Trade
        fields = '__all__'
