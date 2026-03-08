'use client';
import React, { useEffect, useRef, useImperativeHandle, forwardRef } from 'react';
import { createChart, ColorType, IChartApi, CandlestickSeries, ISeriesApi, Time, createSeriesMarkers } from 'lightweight-charts';




interface Trade {
    entry_time: string;
    exit_time: string;
    entry_price: number;
    exit_price: number;
    type: 'CALL' | 'PUT';
    strike: number;
    pnl: number;
    pnl_pct: number;
    status: 'OPEN' | 'CLOSED';
    exit_reason: string;
}

interface BacktestChartProps {
    data: any[];
    trades: Trade[];
    currentIndex: number;
}

export const BacktestChart = ({ data, trades, currentIndex }: BacktestChartProps) => {
    const chartContainerRef = useRef<HTMLDivElement>(null);
    const chartRef = useRef<IChartApi | null>(null);
    const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);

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
            height: 500,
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

        seriesRef.current = candleSeries;
        chartRef.current = chart;

        const handleResize = () => {
            if (chartRef.current && chartContainerRef.current) {
                chartRef.current.applyOptions({ width: chartContainerRef.current.clientWidth });
            }
        };

        window.addEventListener('resize', handleResize);

        return () => {
            window.removeEventListener('resize', handleResize);
            chart.remove();
        };
    }, []);

    // Update Data Effect
    useEffect(() => {
        if (!seriesRef.current || data.length === 0) return;

        // Slice data up to currentIndex
        const visibleData = data.slice(0, currentIndex + 1).map(d => ({
            time: (new Date(d.timestamp).getTime() / 1000) as Time,
            open: d.Open,
            high: d.High,
            low: d.Low,
            close: d.Close,
        }));

        seriesRef.current.setData(visibleData);

        // Auto-fit if it's the first few candles or if requested? 
        // For playback, we might want to shift visible range.
        if (chartRef.current && visibleData.length > 0) {
            // Keep last N candles visible would be better, but timeScale().fitContent() is easiest for now
            if (currentIndex < 2) {
                chartRef.current.timeScale().fitContent();
            } else {
                chartRef.current.timeScale().scrollToPosition(0, false); // Scroll to end
            }
        }

        // Markers for Trades
        const markers: any[] = [];

        // Filter trades that have happened by currentIndex
        // We need to map trade times to the data indices or timestamps

        const currentTimestamp = new Date(data[currentIndex].timestamp).getTime() / 1000;

        trades.forEach(trade => {
            const entryTime = new Date(trade.entry_time).getTime() / 1000;
            const exitTime = trade.exit_time ? new Date(trade.exit_time).getTime() / 1000 : null;

            if (entryTime <= currentTimestamp) {
                // Entry Marker
                markers.push({
                    time: entryTime as Time,
                    position: trade.type === 'CALL' ? 'belowBar' : 'aboveBar',
                    color: trade.type === 'CALL' ? '#22c55e' : '#ef4444',
                    shape: trade.type === 'CALL' ? 'arrowUp' : 'arrowDown',
                    text: `${trade.type} ${trade.strike} @ ${trade.entry_price}`
                });
            }

            if (exitTime && exitTime <= currentTimestamp) {
                // Exit Marker
                markers.push({
                    time: exitTime as Time,
                    position: trade.type === 'CALL' ? 'aboveBar' : 'belowBar',
                    color: trade.pnl > 0 ? '#22c55e' : '#ef4444',
                    shape: 'circle',
                    text: `${trade.exit_reason} ${trade.pnl_pct.toFixed(2)}%`
                });
            }
        });

        createSeriesMarkers(seriesRef.current, markers);

    }, [data, currentIndex, trades]);

    return (
        <div className="p-4">
            <div ref={chartContainerRef} className="w-full h-[500px] bg-background/50 rounded-xl border border-white/5 shadow-inner overflow-hidden" />
        </div>
    );
};
