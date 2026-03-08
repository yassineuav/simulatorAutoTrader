from rest_framework import serializers
from .models import MLModel

class MLModelSerializer(serializers.ModelSerializer):
    symbol_name = serializers.ReadOnlyField(source='symbol.name')
    
    class Meta:
        model = MLModel
        fields = '__all__'
