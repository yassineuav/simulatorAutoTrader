'use client';
// Build Cache Buster: 2026-02-23-1227
import { createChart, ColorType, IChartApi, CandlestickSeries, ISeriesApi, createSeriesMarkers } from 'lightweight-charts';
import React, { useEffect, useRef } from 'react';
import api from '@/lib/api';

interface LiveChartProps {
    symbol: string;
    timeframe: string;
    signals?: any[];
}

export const LiveChart = ({ symbol, timeframe, signals }: LiveChartProps) => {
    const chartContainerRef = useRef<HTMLDivElement>(null);
    const chartRef = useRef<IChartApi | null>(null);
    const candleSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);

    // 1. Chart Initialization and OHLCV Data
    useEffect(() => {
        if (!chartContainerRef.current) return;

        const chart = createChart(chartContainerRef.current, {
            layout: {
                background: { type: ColorType.Solid, color: 'transparent' },
                textColor: '#9ca3af',
            },
            grid: {
                vertLines: { color: '#27272a' },
                horzLines: { color: '#27272a' },
            },

            width: chartContainerRef.current.clientWidth,
            height: 600,
            timeScale: {
                timeVisible: true,
                secondsVisible: false,
            },
        });

        const candleSeries = chart.addSeries(CandlestickSeries, {
            upColor: '#22c55e',
            downColor: '#ef4444',
            borderVisible: false,
            wickUpColor: '#22c55e',
            wickDownColor: '#ef4444',
        });

        candleSeriesRef.current = candleSeries;
        chartRef.current = chart;

        const fetchData = async () => {
            if (!symbol || !timeframe) return;
            try {
                const dataRes = await api.get(`/market/data/chart/`, {
                    params: { symbol, interval: timeframe }
                });
                if (dataRes.data && Array.isArray(dataRes.data) && candleSeriesRef.current) {
                    candleSeriesRef.current.setData(dataRes.data);
                }
            } catch (err) {
                console.error("Failed to fetch chart data for", symbol, err);
            }
        };

        fetchData();
        const interval = setInterval(fetchData, 30000);

        const handleResize = () => {
            if (chartRef.current && chartContainerRef.current) {
                chartRef.current.applyOptions({ width: chartContainerRef.current.clientWidth });
            }
        };

        window.addEventListener('resize', handleResize);

        return () => {
            window.removeEventListener('resize', handleResize);
            clearInterval(interval);
            chart.remove();
            chartRef.current = null;
            candleSeriesRef.current = null;
        };
    }, [symbol, timeframe]);

    // 2. Reactive Signal Markers
    useEffect(() => {
        if (!candleSeriesRef.current || !signals) return;

        const filteredSignals = signals.filter((s: any) => s.symbol_name === symbol || s.symbol === symbol);
        const markers = filteredSignals
            .map((s: any) => {
                const time = Math.floor(new Date(s.timestamp).getTime() / 1000);
                if (isNaN(time)) return null;
                return {
                    time: time,
                    position: s.direction === 'BULLISH' ? 'belowBar' : s.direction === 'BEARISH' ? 'aboveBar' : 'inBar',
                    color: s.direction === 'BULLISH' ? '#22c55e' : s.direction === 'BEARISH' ? '#ef4444' : s.direction === 'EXIT' ? '#f59e0b' : '#3b82f6',
                    shape: s.direction === 'BULLISH' ? 'arrowUp' : s.direction === 'BEARISH' ? 'arrowDown' : s.direction === 'EXIT' ? 'circle' : 'circle',
                    text: s.direction === 'EXIT' ? 'EXIT' : `${s.direction} (${Math.round((s.confidence || 0) * 100)}%)`,
                };
            })
            .filter((m: any) => m !== null) as any[];

        createSeriesMarkers(candleSeriesRef.current as any, markers as any);
    }, [signals, symbol]);

    return (
        <div ref={chartContainerRef} className="w-full h-[600px] bg-card/20 rounded-xl border-none shadow-sm overflow-hidden" />
    );
};
