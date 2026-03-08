"use client"

import { useState, useEffect, useRef } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { BacktestChart } from "@/components/backtest/BacktestChart"
import { Play, Pause, FastForward, Rewind, ChevronRight, ChevronLeft, Database } from "lucide-react"
import { LineChart, Line, BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer, ReferenceLine } from "recharts"
import { cn } from "@/lib/utils"

export default function BacktestPage() {
    // Config State
    const [symbol, setSymbol] = useState("SPY")
    const [timeframe, setTimeframe] = useState("5m")
    const [initialBalance, setInitialBalance] = useState(1000)
    const [riskPerTrade, setRiskPerTrade] = useState(20)
    const [tpPercent, setTpPercent] = useState(100)
    const [slPercent, setSlPercent] = useState(20)
    const [confidence, setConfidence] = useState(0.60)
    const [strikeOffset, setStrikeOffset] = useState(-1)

    // Visualization State
    const [showChart, setShowChart] = useState(false)
    const [isPlaying, setIsPlaying] = useState(false)
    const [playbackSpeed, setPlaybackSpeed] = useState(1)
    const [currentIndex, setCurrentIndex] = useState(0)

    // Data State
    const [loading, setLoading] = useState(false)
    const [backtestData, setBacktestData] = useState<any>(null)
    const [error, setError] = useState<string | null>(null)

    // Models State for Shortcuts
    const [availableModels, setAvailableModels] = useState<any[]>([])

    // Fetch Available Models
    useEffect(() => {
        const fetchModels = async () => {
            try {
                const response = await fetch("http://localhost:8000/api/ml/models/")
                if (response.ok) {
                    const data = await response.json()
                    const modelsList = data.results ? data.results : data
                    // Filter for active models only
                    setAvailableModels(modelsList.filter((m: any) => m.is_active))
                }
            } catch (err) {
                console.error("Failed to fetch models for shortcuts", err)
            }
        }
        fetchModels()
    }, [])

    // Group models by symbol and timeframe to find the best configuration
    const uniqueShortcuts = Array.from(new Map(
        availableModels.map(m => [`${m.symbol_name}-${m.timeframe}`, m])
    ).values());

    const handleShortcutClick = (mod: any) => {
        setSymbol(mod.symbol_name)
        setTimeframe(mod.timeframe)
        // If accuracy > 0.60, use it, else default to 0.60
        const parsedConf = mod.accuracy && mod.accuracy > 0.5 ? Number(mod.accuracy.toFixed(2)) : 0.60
        setConfidence(parsedConf)
    }

    // Playback Loop
    useEffect(() => {
        let interval: NodeJS.Timeout
        if (isPlaying && backtestData && currentIndex < backtestData.equity_curve.length - 1) {
            interval = setInterval(() => {
                setCurrentIndex(prev => {
                    if (prev >= backtestData.equity_curve.length - 1) {
                        setIsPlaying(false)
                        return prev
                    }
                    return prev + 1
                })
            }, 1000 / playbackSpeed) // 1 sec divided by speed
        }
        return () => clearInterval(interval)
    }, [isPlaying, backtestData, currentIndex, playbackSpeed])

    const runBacktest = async () => {
        setLoading(true)
        setError(null)
        setBacktestData(null)

        try {
            const response = await fetch("http://localhost:8000/api/backtest/run/", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    symbol,
                    timeframe,
                    initial_capital: initialBalance,
                    risk_per_trade: riskPerTrade,
                    tp_percent: tpPercent,
                    sl_percent: slPercent,
                    confidence: confidence,
                    strike_offset: strikeOffset
                })
            })

            const data = await response.json()
            if (!response.ok) throw new Error(data.error || "Backtest failed")

            setBacktestData(data)
            setCurrentIndex(0)
            if (showChart) {
                setIsPlaying(true)
            }
        } catch (err: any) {
            setError(err.message)
        } finally {
            setLoading(false)
        }
    }

    // Calculations for win/loss
    const winningTrades = backtestData ? backtestData.trades.filter((t: any) => t.pnl > 0).length : 0;
    const losingTrades = backtestData ? backtestData.trades.filter((t: any) => t.pnl <= 0).length : 0;

    // Helper to format currency
    const fmtMoney = (val: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(val)

    const formatShortDate = (dateString: string) => {
        const d = new Date(dateString);
        return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
    };

    return (
        <div className="container mx-auto p-6 space-y-8">
            <div className="flex flex-col gap-1">
                <h1 className="text-3xl font-bold tracking-tight bg-gradient-to-r from-white to-white/60 bg-clip-text text-transparent">Backtest & Risk Management</h1>
                <p className="text-muted-foreground text-sm">Simulate and optimize your 0DTE trading strategies</p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
                {/* Configuration Panel & Shortcuts Area */}
                <div className="lg:col-span-1 space-y-6">
                    {/* Trained Models Shortcuts */}
                    {uniqueShortcuts.length > 0 && (
                        <div className="space-y-3 animate-in fade-in duration-500">
                            <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                                <Database className="h-4 w-4 text-primary" />
                                Available Models
                            </div>
                            <div className="flex flex-wrap gap-2">
                                {uniqueShortcuts.map((mod: any) => (
                                    <Button
                                        key={`${mod.symbol_name}-${mod.timeframe}`}
                                        variant="outline"
                                        size="sm"
                                        onClick={() => handleShortcutClick(mod)}
                                        className={`
                                            bg-card/40 backdrop-blur-xl border-white/5 hover:border-primary/50 hover:bg-white/10 transition-all 
                                            ${symbol === mod.symbol_name && timeframe === mod.timeframe ? 'border-primary shadow-[0_0_15px_rgba(59,130,246,0.15)] bg-white/5 text-primary' : 'text-muted-foreground hover:text-white'}
                                        `}
                                    >
                                        <span className="font-bold mr-1">{mod.symbol_name}</span>
                                        <span className="bg-white/10 px-1 py-0.5 rounded mx-1">{mod.timeframe}</span>
                                        <span className="text-emerald-400">{((mod.accuracy || 0) * 100).toFixed(0)}%</span>
                                    </Button>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Configuration Card */}
                    <Card className="bg-card/40 backdrop-blur-2xl border-white/5 shadow-2xl relative overflow-hidden">
                        <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-primary to-blue-400 opacity-80" />
                        <CardHeader className="pb-4">
                            <CardTitle className="text-lg">Configuration</CardTitle>
                            <CardDescription>Set parameters for the backtest simulation.</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="space-y-2">
                                <Label>Symbol</Label>
                                <Input value={symbol} onChange={(e) => setSymbol(e.target.value)} />
                            </div>
                            <div className="space-y-2">
                                <Label>Timeframe</Label>
                                <Select value={timeframe} onValueChange={setTimeframe}>
                                    <SelectTrigger><SelectValue /></SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="1m">1 Minute</SelectItem>
                                        <SelectItem value="5m">5 Minutes</SelectItem>
                                        <SelectItem value="15m">15 Minutes</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label>Start Balance ($)</Label>
                                    <Input type="number" value={initialBalance} onChange={e => setInitialBalance(Number(e.target.value))} />
                                </div>
                                <div className="space-y-2">
                                    <Label>Risk / Trade (%)</Label>
                                    <Input type="number" value={riskPerTrade} onChange={e => setRiskPerTrade(Number(e.target.value))} />
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label>TP (%)</Label>
                                    <Input type="number" value={tpPercent} onChange={e => setTpPercent(Number(e.target.value))} />
                                </div>
                                <div className="space-y-2">
                                    <Label>SL (%)</Label>
                                    <Input type="number" value={slPercent} onChange={e => setSlPercent(Number(e.target.value))} />
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label>Confidence (0-1)</Label>
                                    <Input type="number" step="0.05" value={confidence} onChange={e => setConfidence(Number(e.target.value))} />
                                </div>
                                <div className="space-y-2">
                                    <Label>Strike Offset</Label>
                                    <Input type="number" value={strikeOffset} onChange={e => setStrikeOffset(Number(e.target.value))} />
                                </div>
                            </div>

                            <div className="flex items-center space-x-2 pt-2">
                                <Switch id="visualize" checked={showChart} onCheckedChange={setShowChart} />
                                <Label htmlFor="visualize">Visualize on Chart</Label>
                            </div>

                            <Button className="w-full relative overflow-hidden group bg-primary/90 hover:bg-primary text-primary-foreground shadow-[0_0_20px_rgba(59,130,246,0.2)] hover:shadow-[0_0_25px_rgba(59,130,246,0.4)] transition-all duration-300" size="lg" onClick={runBacktest} disabled={loading}>
                                <div className="absolute inset-0 w-full h-full bg-gradient-to-r from-transparent via-white/10 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-1000 ease-in-out" />
                                {loading ? "Running Simulation..." : "Run Backtest"}
                            </Button>

                            {error && (
                                <div className="p-3 bg-red-500/10 border border-red-500/20 text-red-500 text-sm rounded-lg backdrop-blur-sm">
                                    {error}
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </div>

                {/* Results / Visualization Area */}
                <div className="lg:col-span-3 space-y-6">
                    {/* Metrics Summary */}
                    {backtestData && (
                        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                            <Card className="bg-card/40 backdrop-blur-2xl border-white/5 shadow-xl hover:-translate-y-1 transition-transform duration-300 relative overflow-hidden group">
                                <div className="absolute -right-4 -top-4 w-16 h-16 bg-blue-500/10 rounded-full blur-xl group-hover:bg-blue-500/20 transition-colors" />
                                <CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">Final Equity</CardTitle></CardHeader>
                                <CardContent><div className="text-3xl font-bold bg-gradient-to-br from-white to-white/70 bg-clip-text text-transparent">{fmtMoney(backtestData.final_equity)}</div></CardContent>
                            </Card>
                            <Card className="bg-card/40 backdrop-blur-2xl border-white/5 shadow-xl hover:-translate-y-1 transition-transform duration-300 relative overflow-hidden group">
                                <div className={cn("absolute -right-4 -top-4 w-16 h-16 rounded-full blur-xl transition-colors", backtestData.metrics.total_pnl >= 0 ? "bg-green-500/10 group-hover:bg-green-500/20" : "bg-red-500/10 group-hover:bg-red-500/20")} />
                                <CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">Total P&L</CardTitle></CardHeader>
                                <CardContent>
                                    <div className={cn("text-3xl font-bold tracking-tight", backtestData.metrics.total_pnl >= 0 ? "text-emerald-500 text-shadow-sm shadow-emerald-500/20" : "text-red-500 text-shadow-sm shadow-red-500/20")}>
                                        {backtestData.metrics.total_pnl > 0 ? "+" : ""}{fmtMoney(backtestData.metrics.total_pnl)}
                                    </div>
                                </CardContent>
                            </Card>
                            <Card className="bg-card/40 backdrop-blur-2xl border-white/5 shadow-xl hover:-translate-y-1 transition-transform duration-300 relative overflow-hidden group">
                                <div className="absolute -right-4 -top-4 w-16 h-16 bg-purple-500/10 rounded-full blur-xl group-hover:bg-purple-500/20 transition-colors" />
                                <CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">Win Rate</CardTitle></CardHeader>
                                <CardContent><div className="text-3xl font-bold text-white/90">{(backtestData.metrics.win_rate * 100).toFixed(1)}%</div></CardContent>
                            </Card>
                            <Card className="bg-card/40 backdrop-blur-2xl border-white/5 shadow-xl hover:-translate-y-1 transition-transform duration-300 relative overflow-hidden group">
                                <div className="absolute -right-4 -top-4 w-16 h-16 bg-orange-500/10 rounded-full blur-xl group-hover:bg-orange-500/20 transition-colors" />
                                <CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">Total Trades</CardTitle></CardHeader>
                                <CardContent>
                                    <div className="text-3xl font-bold text-white/90">{backtestData.metrics.total_trades}</div>
                                    <div className="flex items-center gap-3 mt-2 text-sm">
                                        <div className="flex items-center gap-1 font-medium text-emerald-500">
                                            <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                                            {winningTrades} Wins
                                        </div>
                                        <div className="flex items-center gap-1 font-medium text-red-500">
                                            <span className="w-2 h-2 rounded-full bg-red-500"></span>
                                            {losingTrades} Losses
                                        </div>
                                    </div>
                                </CardContent>
                            </Card>
                        </div>
                    )}

                    {/* Analytics Charts Row */}
                    {backtestData && backtestData.trades.length > 0 && (
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 animate-in fade-in slide-in-from-bottom-4 duration-700">
                            {/* Account Growth Chart */}
                            <Card className="bg-card/40 backdrop-blur-2xl border-white/5 shadow-2xl overflow-hidden relative group">
                                <div className="absolute -right-12 -top-12 w-32 h-32 bg-primary/10 rounded-full blur-3xl group-hover:bg-primary/20 transition-colors pointer-events-none" />
                                <CardHeader className="pb-4 border-b border-white/5">
                                    <CardTitle>Account Equity</CardTitle>
                                </CardHeader>
                                <CardContent className="p-4 h-[300px]">
                                    <ResponsiveContainer width="100%" height="100%">
                                        <LineChart data={backtestData.equity_curve} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                                            <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                                            <XAxis
                                                dataKey="timestamp"
                                                tickFormatter={formatShortDate}
                                                stroke="#71717a"
                                                tick={{ fill: '#71717a', fontSize: 12 }}
                                                minTickGap={30}
                                            />
                                            <YAxis
                                                domain={['auto', 'auto']}
                                                tickFormatter={(val) => `$${val}`}
                                                stroke="#71717a"
                                                tick={{ fill: '#71717a', fontSize: 12 }}
                                            />
                                            <RechartsTooltip
                                                contentStyle={{ backgroundColor: 'rgba(12, 12, 14, 0.9)', backdropFilter: 'blur(8px)', borderColor: 'rgba(255,255,255,0.1)', borderRadius: '12px' }}
                                                labelFormatter={(label) => new Date(label).toLocaleString()}
                                                formatter={(value: any) => [fmtMoney(value), 'Equity']}
                                            />
                                            <Line type="monotone" dataKey="equity" stroke="#3b82f6" strokeWidth={3} dot={false} activeDot={{ r: 6, fill: '#3b82f6', stroke: '#fff', strokeWidth: 2 }} className="drop-shadow-[0_0_10px_rgba(59,130,246,0.5)]" />
                                        </LineChart>
                                    </ResponsiveContainer>
                                </CardContent>
                            </Card>

                            {/* PnL Distribution Chart */}
                            <Card className="bg-card/40 backdrop-blur-2xl border-white/5 shadow-2xl overflow-hidden relative group">
                                <div className="absolute -left-12 -top-12 w-32 h-32 bg-emerald-500/10 rounded-full blur-3xl group-hover:bg-emerald-500/20 transition-colors pointer-events-none" />
                                <CardHeader className="pb-4 border-b border-white/5">
                                    <CardTitle>P&L Distribution</CardTitle>
                                </CardHeader>
                                <CardContent className="p-4 h-[300px]">
                                    <ResponsiveContainer width="100%" height="100%">
                                        <BarChart data={backtestData.trades.map((t: any, i: number) => ({ index: i + 1, pnl: t.pnl }))} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                                            <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                                            <XAxis dataKey="index" stroke="#71717a" tick={{ fill: '#71717a', fontSize: 12 }} />
                                            <YAxis stroke="#71717a" tick={{ fill: '#71717a', fontSize: 12 }} tickFormatter={(val) => `$${val}`} />
                                            <RechartsTooltip
                                                cursor={{ fill: '#27272a', opacity: 0.4 }}
                                                contentStyle={{ backgroundColor: 'rgba(12, 12, 14, 0.9)', backdropFilter: 'blur(8px)', borderColor: 'rgba(255,255,255,0.1)', borderRadius: '12px' }}
                                                formatter={(value: any) => [fmtMoney(value), 'PnL']}
                                                labelFormatter={(label) => `Trade #${label}`}
                                            />
                                            <ReferenceLine y={0} stroke="#3f3f46" strokeWidth={1} />
                                            <Bar dataKey="pnl" radius={[4, 4, 0, 0]}>
                                                {backtestData.trades.map((entry: any, index: number) => (
                                                    <Cell key={`cell-${index}`} fill={entry.pnl > 0 ? '#10b981' : '#ef4444'} />
                                                ))}
                                            </Bar>
                                        </BarChart>
                                    </ResponsiveContainer>
                                </CardContent>
                            </Card>
                        </div>
                    )}

                    {/* Chart Visualization */}
                    {showChart && backtestData && (
                        <Card className="overflow-hidden bg-card/40 backdrop-blur-2xl border-white/5 shadow-2xl">
                            <CardHeader className="flex flex-row items-center justify-between pb-4 border-b border-white/5">
                                <div>
                                    <CardTitle>Trade Visualization</CardTitle>
                                    <CardDescription>
                                        <span className="text-primary font-medium">{new Date(backtestData.equity_curve[currentIndex].timestamp).toLocaleString()}</span>
                                    </CardDescription>
                                </div>
                                <div className="flex items-center space-x-2">
                                    <Button variant="outline" size="icon" onClick={() => setCurrentIndex(Math.max(0, currentIndex - 100))}><Rewind className="h-4 w-4" /></Button>
                                    <Button variant="outline" size="icon" onClick={() => setIsPlaying(!isPlaying)}>
                                        {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                                    </Button>
                                    <Button variant="outline" size="icon" onClick={() => setCurrentIndex(Math.min(backtestData.equity_curve.length - 1, currentIndex + 100))}><FastForward className="h-4 w-4" /></Button>

                                    <Select value={String(playbackSpeed)} onValueChange={v => setPlaybackSpeed(Number(v))}>
                                        <SelectTrigger className="w-[80px]"><SelectValue /></SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="0.5">0.5x</SelectItem>
                                            <SelectItem value="1">1x</SelectItem>
                                            <SelectItem value="2">2x</SelectItem>
                                            <SelectItem value="5">5x</SelectItem>
                                            <SelectItem value="100">Max</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                            </CardHeader>
                            <CardContent className="p-0">
                                {/* We need to construct OHLC data from the response to pass to chart */}
                                {/* The backend response currently only returns equity_curve timestamps. 
                                    I need to verify if backend returns OHLC data. 
                                    Looking at services.py, it returns equity_curve, trades, final_equity. 
                                    It DOES NOT return the price data in the result dict! 
                                    I MUST FIX BACKEND TO RETURN PRICE DATA FOR CHART! 
                                    I will assume I'll fix it and access `backtestData.price_data`.
                                */}
                                <BacktestChart
                                    data={backtestData.price_data || []}
                                    trades={backtestData.trades}
                                    currentIndex={currentIndex}
                                />
                            </CardContent>
                        </Card>
                    )}
                </div>
            </div>

            {/* Trade Journal Full Width */}
            {backtestData && (
                <Card className="bg-card/40 backdrop-blur-2xl border-white/5 shadow-2xl overflow-hidden mt-6">
                    <CardHeader className="border-b border-white/5 pb-4">
                        <CardTitle>Trade Journal</CardTitle>
                    </CardHeader>
                    <CardContent className="p-0">
                        <div className="overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead className="bg-white/[0.02] border-b border-white/5 backdrop-blur-md">
                                    <tr className="text-left">
                                        <th className="p-4 font-medium text-muted-foreground whitespace-nowrap">Entry Time</th>
                                        <th className="p-4 font-medium text-muted-foreground">Type</th>
                                        <th className="p-4 font-medium text-muted-foreground">Strike</th>
                                        <th className="p-4 font-medium text-muted-foreground">Entry</th>
                                        <th className="p-4 font-medium text-muted-foreground">Exit</th>
                                        <th className="p-4 font-medium text-muted-foreground text-right whitespace-nowrap">Margin</th>
                                        <th className="p-4 font-medium text-muted-foreground">Result</th>
                                        <th className="p-4 font-medium text-muted-foreground text-right">PnL</th>
                                        <th className="p-4 font-medium text-muted-foreground text-right whitespace-nowrap">End Account</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-white/5">
                                    {backtestData.trades.map((t: any, i: number) => (
                                        <tr key={i} className="hover:bg-white/[0.02] transition-colors">
                                            <td className="p-4 whitespace-nowrap">{new Date(t.entry_time).toLocaleString()}</td>
                                            <td className="p-4">
                                                <span className={cn("px-2 py-1 rounded text-xs font-bold border", t.type === 'CALL' ? 'text-emerald-500 bg-emerald-500/10 border-emerald-500/20' : 'text-red-500 bg-red-500/10 border-red-500/20')}>
                                                    {t.type}
                                                </span>
                                            </td>
                                            <td className="p-4 font-mono">{t.strike}</td>
                                            <td className="p-4 font-mono">${t.entry_price.toFixed(2)}</td>
                                            <td className="p-4">
                                                <span className="font-mono">${t.exit_price.toFixed(2)}</span>
                                                <span className="text-muted-foreground text-xs ml-2">({t.exit_reason})</span>
                                            </td>
                                            <td className="p-4 font-mono text-right text-muted-foreground">
                                                {fmtMoney(t.margin_used)}
                                            </td>
                                            <td className={cn("p-4 font-medium tracking-wide", t.pnl > 0 ? "text-emerald-500" : "text-red-500")}>
                                                {t.pnl > 0 ? "WIN" : "LOSS"}
                                            </td>
                                            <td className={cn("p-4 font-bold text-right tracking-tight", t.pnl > 0 ? "text-emerald-500" : "text-red-500")}>
                                                {t.pnl > 0 ? "+" : ""}{fmtMoney(t.pnl)}
                                                <span className="text-xs ml-1 opacity-80">({((t.pnl / t.margin_used) * 100).toFixed(1)}%)</span>
                                            </td>
                                            <td className="p-4 font-mono font-bold text-right text-white/90">
                                                {fmtMoney(t.capital_after_trade)}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </CardContent>
                </Card>
            )}
        </div>
    )
}
