'use client';
import { LiveChart } from '@/components/dashboard/LiveChart';
import { Activity, TrendingUp, DollarSign, Clock, Play, Square, Settings, ShieldAlert, Database } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import api from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { cn } from "@/lib/utils"

interface Signal {
  id: number;
  symbol: string;
  symbol_name?: string;
  direction: string;
  confidence: number;
  prob_bullish: number;
  prob_bearish: number;
  prob_neutral: number;
  strike_call?: number;
  strike_put?: number;
  timestamp: string;
}

const fmtMoney = (val: string | number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(val))

export default function Home() {
  const [signals, setSignals] = useState<Signal[]>([]);

  // Alpaca State
  const [alpacaAccount, setAlpacaAccount] = useState<any>(null);
  const [alpacaHistory, setAlpacaHistory] = useState<any[]>([]);
  const [alpacaPositions, setAlpacaPositions] = useState<any[]>([]);

  // Bot State
  const [botStatus, setBotStatus] = useState<{
    is_running: boolean;
    config?: any;
    open_positions?: Record<string, {
      symbol: string;
      qty: number;
      entry_underlying: number | string;
      type: string;
      order_id: string;
      tp_level: number | string;
      sl_level: number | string;
      use_manual_exit: boolean;
      use_reversal_exit: boolean;
    }> | null;
  }>({ is_running: false, open_positions: {} });
  const [availableModels, setAvailableModels] = useState<any[]>([]);
  const [selectedModelId, setSelectedModelId] = useState<string | null>(null);

  // Config State
  const [symbol, setSymbol] = useState("SPY");
  const [timeframe, setTimeframe] = useState("5m");
  const [entryModelId, setEntryModelId] = useState("");
  const [exitModelId, setExitModelId] = useState("");
  const [riskPct, setRiskPct] = useState(0.10);
  const [tpPct, setTpPct] = useState(0.20);
  const [slPct, setSlPct] = useState(0.10);
  const [strikeOffset, setStrikeOffset] = useState(1);
  const [predictionInterval, setPredictionInterval] = useState("1m");
  const [useManualExit, setUseManualExit] = useState(true);
  const [useReversalExit, setUseReversalExit] = useState(false);
  const [dashboardRefreshRate, setDashboardRefreshRate] = useState(30000); // Default 30s
  const [predictionDetail, setPredictionDetail] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const sigRes = await api.get('/trading/signals/').catch(e => { console.error("Signals Error", e); return null; });
        if (sigRes) setSignals(sigRes.data.results || sigRes.data);

        const accRes = await api.get('/trading/alpaca/account/').catch(e => { console.error("Alpaca Account Error", e); return null; });
        if (accRes && accRes.data && !accRes.data.error) setAlpacaAccount(accRes.data);

        const histRes = await api.get('/trading/alpaca/history/').catch(e => { console.error("Alpaca History Error", e); return null; });
        if (histRes && histRes.data && !histRes.data.error) setAlpacaHistory(histRes.data);

        const statusRes = await api.get('/trading/bot/status/').catch(e => { console.error("Bot Status Error", e); return null; });
        if (statusRes && statusRes.data) setBotStatus(statusRes.data);

        const posRes = await api.get('/trading/alpaca/positions/').catch(e => { console.error("Alpaca Positions Error", e); return null; });
        if (posRes && posRes.data && !posRes.data.error) setAlpacaPositions(posRes.data);

      } catch (error) {
        console.error("Failed to fetch dashboard pulse", error);
      }
    };

    const fetchModels = async () => {
      try {
        const response = await fetch("http://localhost:8000/api/ml/models/")
        if (response.ok) {
          const data = await response.json()
          const modelsList = data.results ? data.results : data
          setAvailableModels(modelsList.filter((m: any) => m.is_active))
        }
      } catch (err) {
        console.error("Failed to fetch models", err)
      }
    }

    const fetchPrediction = async () => {
      if (!symbol || !timeframe) return;
      try {
        const params = new URLSearchParams();
        if (entryModelId) params.append('cont_model_id', entryModelId);
        if (exitModelId) params.append('rev_model_id', exitModelId);

        const response = await api.get(`/ml/predict/${symbol}/${timeframe}/?${params.toString()}`);
        if (response.data) setPredictionDetail(response.data);
      } catch (err: any) {
        if (err.response?.status !== 404) {
          console.error("Failed to fetch live prediction", err);
        } else {
          setPredictionDetail(null); // Reset if no prediction available
        }
      }
    };

    let pollTimer: NodeJS.Timeout;

    const poll = async () => {
      await fetchData();
      await fetchPrediction();
      pollTimer = setTimeout(poll, dashboardRefreshRate);
    };

    fetchModels();
    poll();

    return () => {
      if (pollTimer) clearTimeout(pollTimer);
    };
  }, [symbol, timeframe, dashboardRefreshRate, entryModelId, exitModelId]);



  const handleToggleBot = async () => {
    setLoading(true);
    try {
      const action = botStatus.is_running ? 'stop' : 'start';
      await api.post('/trading/bot/control/', {
        action,
        config: {
          symbol,
          timeframe,
          entry_model_id: entryModelId,
          exit_model_id: exitModelId,
          risk_pct: riskPct,
          tp_pct: tpPct,
          sl_pct: slPct,
          strike_offset: strikeOffset,
          prediction_interval: predictionInterval,
          use_manual_exit: useManualExit,
          use_reversal_exit: useReversalExit
        }
      });

      // Poll immediately
      const statusRes = await api.get('/trading/bot/status/');
      if (statusRes.data) setBotStatus(statusRes.data);
    } catch (e) {
      console.error("Failed to toggle bot", e);
    } finally {
      setLoading(false);
    }
  };

  // Group available models by type for selectors
  const entryModels = availableModels.filter(m => m.model_type === 'CONTINUATION');
  const exitModels = availableModels.filter(m => m.model_type === 'REVERSAL');

  // Group models by symbol and timeframe for Quick Select
  const groupedModels = availableModels.reduce((acc: any[], model: any) => {
    const key = `${model.symbol_name}-${model.timeframe}`;
    let group = acc.find(g => g.key === key);
    if (!group) {
      group = {
        key,
        symbol: model.symbol_name,
        timeframe: model.timeframe,
        continuation: null,
        reversal: null
      };
      acc.push(group);
    }

    if (model.model_type === 'CONTINUATION') {
      group.continuation = model;
    } else if (model.model_type === 'REVERSAL') {
      group.reversal = model;
    }
    return acc;
  }, []);



  // Helper to extract strike from Alpaca option symbol (e.g., SPY231027C00450000)
  const getStrikeFromSymbol = (sym: string) => {
    // Basic heuristic: last 8 chars are usually the price in 1000s
    if (sym.length > 10) {
      const match = sym.match(/([CP])(\d+)$/);
      if (match) {
        return (Number(match[2]) / 1000).toFixed(1);
      }
    }
    return "-";
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight bg-gradient-to-r from-white to-white/60 bg-clip-text text-transparent">Dashboard</h1>
          <p className="text-muted-foreground text-sm mt-1">Real-time trading alpha with live OHLCV data and predictive insights</p>
        </div>
        <div className="flex items-center gap-2 bg-card/50 backdrop-blur-xl border border-white/5 rounded-full px-4 py-2 shadow-lg">
          <span className="relative flex h-2.5 w-2.5">
            <span className={cn("absolute inline-flex h-full w-full rounded-full opacity-75", botStatus.is_running ? "animate-ping bg-green-400" : "bg-red-400")}></span>
            <span className={cn("relative inline-flex rounded-full h-2.5 w-2.5", botStatus.is_running ? "bg-green-500" : "bg-red-500")}></span>
          </span>
          <span className={cn("text-sm font-medium ml-1 tracking-wide", botStatus.is_running ? "text-green-500" : "text-red-500")}>
            {botStatus.is_running ? "BOT ACTIVE" : "BOT STOPPED"}
          </span>
        </div>
      </div>

      {/* Trained Model Quick Select */}
      <div className="flex items-center gap-3 overflow-x-auto pb-4 scrollbar-hide">
        <div className="flex items-center gap-2 px-4 py-2 bg-white/5 rounded-2xl border border-white/10 shrink-0 h-[72px]">
          <Database className="w-5 h-5 text-primary" />
          <div className="flex flex-col">
            <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Quick</span>
            <span className="text-xs font-black uppercase tracking-wider text-white">Select</span>
          </div>
        </div>

        {groupedModels.length === 0 ? (
          <div className="text-sm text-muted-foreground py-2 italic font-light px-4">Training models available soon...</div>
        ) : (
          groupedModels.map((group) => {
            const isSelected = (group.continuation && String(group.continuation.id) === entryModelId) ||
              (group.reversal && String(group.reversal.id) === exitModelId);
            const isFullPair = group.continuation && group.reversal &&
              String(group.continuation.id) === entryModelId &&
              String(group.reversal.id) === exitModelId;

            return (
              <div
                key={group.key}
                className={cn(
                  "flex items-stretch p-1.5 rounded-2xl border transition-all duration-300 min-w-[240px] group",
                  isSelected
                    ? "bg-primary/10 border-primary/40 shadow-[0_0_20px_rgba(var(--primary-rgb),0.1)]"
                    : "bg-card/40 border-white/5 hover:border-white/20 hover:bg-white/5"
                )}
              >
                {/* Info Section */}
                <div className="flex flex-col justify-center px-4 border-r border-white/5 min-w-[100px]">
                  <div className="text-sm font-black text-white mb-0.5 tracking-tight">{group.symbol}</div>
                  <div className="text-[10px] font-bold text-muted-foreground uppercase opacity-70 tracking-widest">{group.timeframe}</div>
                </div>

                {/* Selection Buttons */}
                <div className="flex-1 flex flex-col gap-1.5 pl-3 justify-center">
                  <div className="flex gap-1.5">
                    {group.continuation && (
                      <button
                        onClick={() => {
                          setSymbol(group.symbol);
                          setTimeframe(group.timeframe);
                          setEntryModelId(String(group.continuation.id));
                        }}
                        className={cn(
                          "flex-1 text-[9px] font-bold py-1.5 px-2 rounded-xl border transition-all flex flex-col items-center",
                          entryModelId === String(group.continuation.id)
                            ? "bg-emerald-500 text-white border-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.3)]"
                            : "bg-emerald-500/10 text-emerald-400 border-emerald-500/20 hover:bg-emerald-500/20"
                        )}
                        title={`Select Continuation Model #${group.continuation.id}`}
                      >
                        <span className="opacity-70">CONT</span>
                        <span className="text-[10px] font-black">{Math.round(group.continuation.accuracy * 100)}%</span>
                      </button>
                    )}
                    {group.reversal && (
                      <button
                        onClick={() => {
                          setSymbol(group.symbol);
                          setTimeframe(group.timeframe);
                          setExitModelId(String(group.reversal.id));
                        }}
                        className={cn(
                          "flex-1 text-[9px] font-bold py-1.5 px-2 rounded-xl border transition-all flex flex-col items-center",
                          exitModelId === String(group.reversal.id)
                            ? "bg-rose-500 text-white border-rose-400 shadow-[0_0_10px_rgba(244,63,94,0.3)]"
                            : "bg-rose-500/10 text-rose-400 border-rose-500/20 hover:bg-rose-500/20"
                        )}
                        title={`Select Reversal Model #${group.reversal.id}`}
                      >
                        <span className="opacity-70">REV</span>
                        <span className="text-[10px] font-black">{Math.round(group.reversal.accuracy * 100)}%</span>
                      </button>
                    )}
                  </div>

                  {group.continuation && group.reversal && (
                    <button
                      onClick={() => {
                        setSymbol(group.symbol);
                        setTimeframe(group.timeframe);
                        setEntryModelId(String(group.continuation.id));
                        setExitModelId(String(group.reversal.id));
                      }}
                      className={cn(
                        "w-full text-[8px] font-black py-1 px-2 rounded-lg border transition-all flex items-center justify-center gap-1",
                        isFullPair
                          ? "bg-primary text-white border-primary shadow-[0_0_15px_rgba(var(--primary-rgb),0.4)]"
                          : "bg-primary/5 text-primary/70 border-primary/10 hover:bg-primary/20"
                      )}
                    >
                      {isFullPair ? "ACTIVE PAIR" : "ACTIVATE PAIR"}
                      {isFullPair && <div className="w-1 h-1 rounded-full bg-white animate-pulse" />}
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Alpaca Account Banner */}
      {
        alpacaAccount && (
          <div className="bg-gradient-to-r from-blue-900/40 via-blue-800/10 to-transparent border border-blue-500/20 rounded-2xl p-4 flex items-center justify-between shadow-lg backdrop-blur-md">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-blue-500/20 border border-blue-500/30 flex items-center justify-center">
                <ShieldAlert className="h-5 w-5 text-blue-400" />
              </div>
              <div>
                <h3 className="text-sm font-medium text-blue-300">Alpaca Account ({alpacaAccount.status})</h3>
                <div className="text-xs text-muted-foreground">ID: {alpacaAccount.account_number}</div>
              </div>
            </div>

            <div className="flex gap-8">
              <div>
                <div className="text-xs text-blue-400/70 uppercase tracking-wider font-semibold">Equity</div>
                <div className="text-xl font-bold text-white">{fmtMoney(alpacaAccount.equity)}</div>
              </div>
              <div>
                <div className="text-xs text-blue-400/70 uppercase tracking-wider font-semibold">Buying Power</div>
                <div className="text-xl font-bold text-white">{fmtMoney(alpacaAccount.buying_power)}</div>
              </div>
              <div>
                <div className="text-xs text-blue-400/70 uppercase tracking-wider font-semibold">Day Trades</div>
                <div className="text-xl font-bold text-white">{alpacaAccount.daytrade_count} / 3</div>
              </div>
            </div>
          </div>
        )
      }

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main Area: Chart & Config */}
        <div className="lg:col-span-2 space-y-6">
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-primary" />
              <h2 className="text-xl font-semibold bg-gradient-to-r from-white to-white/60 bg-clip-text text-transparent">Live Market Data ({symbol})</h2>
            </div>
            <Card className="bg-card/40 backdrop-blur-2xl border-white/5 shadow-2xl overflow-hidden rounded-2xl p-0">
              <LiveChart symbol={symbol} timeframe={timeframe} signals={signals} />
            </Card>
          </div>

          {/* Bot Control Form */}
          <Card className="bg-card/40 backdrop-blur-2xl border-white/5 shadow-2xl relative overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-blue-500 to-primary opacity-80" />
            <CardHeader className="pb-4">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-lg flex items-center gap-2">
                    <Settings className="w-5 h-5 text-primary" />
                    Live Engine Configuration
                  </CardTitle>
                  <CardDescription>Setup models and risk parameters for live execution</CardDescription>
                </div>

                <Button
                  variant={botStatus.is_running ? "destructive" : "default"}
                  className={cn(
                    "relative overflow-hidden font-bold tracking-wide w-40",
                    !botStatus.is_running && "bg-green-600 hover:bg-green-500 text-white"
                  )}
                  onClick={handleToggleBot}
                  disabled={loading}
                >
                  {botStatus.is_running ? (
                    <><Square className="w-4 h-4 mr-2" /> STOP BOT</>
                  ) : (
                    <><Play className="w-4 h-4 mr-2 fill-current" /> START BOT</>
                  )}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="pt-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                {/* Left Column: Configuration Inputs */}
                <div className="space-y-6">
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                    <div className="space-y-2">
                      <Label>Symbol</Label>
                      <Input value={symbol} onChange={e => setSymbol(e.target.value.toUpperCase())} />
                    </div>
                    <div className="space-y-2">
                      <Label>Timeframe</Label>
                      <Select value={timeframe} onValueChange={setTimeframe}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="1m">1m</SelectItem>
                          <SelectItem value="5m">5m</SelectItem>
                          <SelectItem value="15m">15m</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label className="text-emerald-400">Entry Model (Cont)</Label>
                      <Select value={entryModelId} onValueChange={setEntryModelId}>
                        <SelectTrigger><SelectValue placeholder="Select..." /></SelectTrigger>
                        <SelectContent>
                          {entryModels.map(m => (
                            <SelectItem key={m.id} value={String(m.id)}>
                              ID {m.id} ({(m.accuracy * 100).toFixed(0)}%)
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label className="text-rose-400">Exit Model (Rev)</Label>
                      <Select value={exitModelId} onValueChange={setExitModelId}>
                        <SelectTrigger><SelectValue placeholder="Select..." /></SelectTrigger>
                        <SelectContent>
                          {exitModels.map(m => (
                            <SelectItem key={m.id} value={String(m.id)}>
                              ID {m.id} ({(m.accuracy * 100).toFixed(0)}%)
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label>Risk Per Trade (%)</Label>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        max="100"
                        value={riskPct * 100}
                        onChange={e => setRiskPct(Number(e.target.value) / 100)}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-green-500">TP (Option %)</Label>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        value={tpPct * 100}
                        onChange={e => setTpPct(Number(e.target.value) / 100)}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-red-500">SL (Option %)</Label>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        value={slPct * 100}
                        onChange={e => setSlPct(Number(e.target.value) / 100)}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Strike Offset</Label>
                      <Input type="number" min="0" max="10" value={strikeOffset} onChange={e => setStrikeOffset(Number(e.target.value))} />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-primary">Schedule</Label>
                      <Select value={predictionInterval} onValueChange={setPredictionInterval}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="5s">5s</SelectItem>
                          <SelectItem value="15s">15s</SelectItem>
                          <SelectItem value="30s">30s</SelectItem>
                          <SelectItem value="1m">1m</SelectItem>
                          <SelectItem value="3m">3m</SelectItem>
                          <SelectItem value="5m">5m</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>

                {/* Right Column: Exit Strategy & Insights */}
                <div className="space-y-6">
                  {/* Exit Strategy Toggles */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="flex items-center justify-between p-4 bg-white/5 rounded-2xl border border-white/5 group hover:bg-white/10 transition-all">
                      <div className="flex flex-col gap-1">
                        <Label className="text-sm font-bold flex items-center gap-2">
                          <ShieldAlert className="w-4 h-4 text-emerald-400" />
                          Manual TP/SL
                        </Label>
                        <span className="text-[10px] text-muted-foreground leading-tight">Fixed profit/loss targets</span>
                      </div>
                      <Switch checked={useManualExit} onCheckedChange={setUseManualExit} />
                    </div>

                    <div className="flex items-center justify-between p-4 bg-white/5 rounded-2xl border border-white/5 group hover:bg-white/10 transition-all">
                      <div className="flex flex-col gap-1">
                        <Label className="text-sm font-bold flex items-center gap-2">
                          <TrendingUp className="w-4 h-4 text-rose-400" />
                          Reversal Exit
                        </Label>
                        <span className="text-[10px] text-muted-foreground leading-tight">Trend change signals</span>
                      </div>
                      <Switch checked={useReversalExit} onCheckedChange={setUseReversalExit} />
                    </div>
                  </div>

                  {/* Live Prediction Insights */}
                  {predictionDetail ? (
                    <div className="p-5 bg-primary/5 rounded-2xl border border-primary/20 space-y-4 animate-in fade-in duration-700">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Live Model Insights</h3>
                        <div className="flex items-center gap-1.5">
                          <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                          <span className="text-[10px] text-emerald-500 font-bold uppercase tracking-tighter">
                            Real-time Analysis {predictionDetail.timestamp && !isNaN(new Date(predictionDetail.timestamp).getTime()) && `• ${new Date(predictionDetail.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div className="bg-black/20 rounded-xl p-3 border border-white/5 space-y-2">
                          <div className="flex justify-between items-center text-[10px] font-bold uppercase text-muted-foreground">
                            <span>Bias</span>
                            <span className={cn(
                              predictionDetail.direction === 'BULLISH' ? 'text-emerald-400' :
                                predictionDetail.direction === 'BEARISH' ? 'text-rose-400' : 'text-white/60'
                            )}>
                              {predictionDetail.direction}
                            </span>
                          </div>
                          <div className="h-1.5 w-full bg-black/40 rounded-full overflow-hidden flex">
                            <div className="h-full bg-emerald-500" style={{ width: `${predictionDetail.prob_continuation * 100}%` }} />
                            <div className="h-full bg-white/10" style={{ width: `${predictionDetail.prob_neutral * 100}%` }} />
                            <div className="h-full bg-rose-500" style={{ width: `${predictionDetail.prob_reversal * 100}%` }} />
                          </div>
                          <div className="flex justify-between items-center text-[9px] font-mono opacity-60">
                            <span>{Math.round(predictionDetail.prob_continuation * 100)}% B</span>
                            <span>{Math.round(predictionDetail.prob_neutral * 100)}% N</span>
                            <span>{Math.round(predictionDetail.prob_reversal * 100)}% S</span>
                          </div>
                        </div>

                        <div className="bg-black/20 rounded-xl p-3 border border-white/5 flex flex-col justify-center items-center gap-1">
                          <span className="text-[10px] font-bold uppercase text-muted-foreground">AI Conf.</span>
                          <div className="text-xl font-black text-white tracking-tighter">
                            {Math.round(predictionDetail.confidence * 100)}%
                            <span className="text-[10px] text-primary ml-1 font-bold">Score</span>
                          </div>
                        </div>

                        <div className="bg-black/20 rounded-xl p-3 border border-white/5 grid grid-cols-2 gap-2 content-center">
                          <div className="flex flex-col">
                            <span className="text-[9px] font-bold uppercase text-muted-foreground">Call</span>
                            <span className="text-xs font-bold text-emerald-400">
                              ${typeof predictionDetail.strike_call === 'number' ? predictionDetail.strike_call.toFixed(2) : Number(predictionDetail.strike_call || 0).toFixed(2)}
                            </span>
                          </div>
                          <div className="flex flex-col text-right">
                            <span className="text-[9px] font-bold uppercase text-muted-foreground">Put</span>
                            <span className="text-xs font-bold text-rose-400">
                              ${typeof predictionDetail.strike_put === 'number' ? predictionDetail.strike_put.toFixed(2) : Number(predictionDetail.strike_put || 0).toFixed(2)}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="h-full flex items-center justify-center border border-dashed border-white/10 rounded-2xl p-8">
                      <p className="text-xs text-muted-foreground italic">Waiting for next prediction window...</p>
                    </div>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Signal Feed / Sidebar */}
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-primary" />
            <h2 className="text-xl font-semibold">Live Signals</h2>
          </div>
          <div className="bg-card/40 backdrop-blur-2xl border border-white/5 rounded-2xl p-4 h-[500px] overflow-y-auto space-y-3 custom-scrollbar relative shadow-xl">
            {/* Subtle gradient overlay at top for depth */}
            <div className="sticky top-0 h-4 bg-gradient-to-b from-card/40 to-transparent z-10 -mt-4 -mx-4 rounded-t-2xl pointer-events-none" />
            {signals.length === 0 ? (
              <p className="text-muted-foreground text-center py-4">No active signals</p>
            ) : (
              signals.map((signal) => (
                <SignalItem
                  key={signal.id}
                  symbol={signal.symbol_name || signal.symbol}
                  direction={signal.direction}
                  confidence={signal.confidence}
                  prob_bullish={signal.prob_bullish}
                  prob_bearish={signal.prob_bearish}
                  prob_neutral={signal.prob_neutral}
                  strike_call={signal.strike_call}
                  strike_put={signal.strike_put}
                  time={new Date(signal.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                />
              ))
            )}
          </div>
        </div>
      </div>

      {/* Alpaca Trade History Table */}
      <div className="space-y-4 pt-6">
        <div className="flex items-center gap-2">
          <Activity className="h-5 w-5 text-primary" />
          <h2 className="text-xl font-semibold">Active Alpaca Positions</h2>
        </div>

        {/* Active Position / Exit Order Monitors */}
        {(() => {
          const positions = botStatus.open_positions ? Object.values(botStatus.open_positions) : [];
          // Defensive check for legacy singular key
          const legacyPos = (botStatus as any).open_position;
          const allPositions = [...positions, ...(legacyPos ? [legacyPos] : [])];

          if (allPositions.length > 0) {
            return (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                {allPositions.map((pos, idx) => (
                  <div key={pos.symbol || idx} className="bg-card/40 backdrop-blur-2xl border border-primary/20 rounded-2xl p-6 relative overflow-hidden group shadow-2xl animate-in fade-in slide-in-from-top-4 duration-700">
                    <div className="absolute top-0 right-0 p-8 opacity-5">
                      <ShieldAlert className="h-32 w-32 text-primary" />
                    </div>

                    <div className="relative z-10">
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-6">
                        <div className="flex items-center gap-4">
                          <div className="h-14 w-14 bg-primary/10 rounded-2xl flex items-center justify-center border border-primary/20">
                            <Activity className="h-7 w-7 text-primary animate-pulse" />
                          </div>
                          <div>
                            <h3 className="text-xl font-black text-white tracking-tight">Active Position Monitor</h3>
                            <div className="flex items-center gap-2 mt-1">
                              <span className="px-2 py-0.5 bg-emerald-500/20 text-emerald-400 text-[10px] font-bold rounded uppercase tracking-wider">
                                {pos.symbol}
                              </span>
                              <span className={cn(
                                "px-2 py-0.5 text-[10px] font-bold rounded uppercase tracking-wider",
                                pos.type === 'BULLISH' ? "bg-green-500/20 text-green-500" : "bg-red-500/20 text-red-500"
                              )}>
                                {pos.type}
                              </span>
                              {pos.use_reversal_exit && (
                                <span className="px-2 py-1 bg-rose-500/20 text-rose-400 text-[9px] font-black rounded uppercase tracking-wider flex items-center gap-1 border border-rose-500/30">
                                  <TrendingUp className="h-2.5 w-2.5" /> REVERSAL ACTIVE
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex gap-8">
                          <div className="text-right">
                            <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest block mb-1">Qty</span>
                            <span className="text-2xl font-black text-white">{pos.qty}</span>
                          </div>
                          <div className="text-right">
                            <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest block mb-1">Entry (Und.)</span>
                            <span className="text-2xl font-black text-white">${Number(pos.entry_underlying).toFixed(2)}</span>
                          </div>
                          {(pos as any).actual_pnl !== undefined && (
                            <div className="text-right min-w-[100px] border-l border-white/10 pl-8">
                              <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest block mb-1">Live Contract P/L</span>
                              <span className={cn(
                                "text-2xl font-black tracking-tighter",
                                (pos as any).actual_pnl >= 0 ? "text-emerald-400" : "text-rose-400"
                              )}>
                                {((pos as any).actual_pnl * 100).toFixed(2)}%
                              </span>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="relative overflow-hidden bg-emerald-500/5 border border-emerald-500/20 rounded-2xl p-5 group/item hover:border-emerald-500/40 transition-all duration-300">
                          <div className="flex items-center justify-between relative z-10">
                            <div>
                              <span className="text-[11px] font-black text-emerald-400 uppercase tracking-widest block mb-2 flex items-center gap-2">
                                Take Profit Target
                                <span className="text-[8px] opacity-40 font-normal normal-case">(Est. Opt %)</span>
                              </span>
                              <span className="text-2xl font-black text-white tracking-tighter">${Number(pos.tp_level).toFixed(2)}</span>
                            </div>
                            <div className="h-10 w-10 bg-emerald-500/10 rounded-xl flex items-center justify-center group-hover/item:scale-110 transition-transform">
                              <TrendingUp className="h-5 w-5 text-emerald-400" />
                            </div>
                          </div>
                          <div className="mt-4 h-1.5 w-full bg-white/5 rounded-full overflow-hidden">
                            <div className="h-full bg-emerald-500/50 w-[75%] animate-pulse" />
                          </div>
                        </div>

                        <div className="relative overflow-hidden bg-rose-500/5 border border-rose-500/20 rounded-2xl p-5 group/item hover:border-rose-500/40 transition-all duration-300">
                          <div className="flex items-center justify-between relative z-10">
                            <div>
                              <span className="text-[11px] font-black text-rose-400 uppercase tracking-widest block mb-2 flex items-center gap-2">
                                Stop Loss Guard
                                <span className="text-[8px] opacity-40 font-normal normal-case">(Est. Opt %)</span>
                              </span>
                              <span className="text-2xl font-black text-white tracking-tighter">${Number(pos.sl_level).toFixed(2)}</span>
                            </div>
                            <div className="h-10 w-10 bg-rose-500/10 rounded-xl flex items-center justify-center group-hover/item:scale-110 transition-transform">
                              <ShieldAlert className="h-5 w-5 text-rose-400" />
                            </div>
                          </div>
                          <div className="mt-4 h-1.5 w-full bg-white/5 rounded-full overflow-hidden">
                            <div className="h-full bg-rose-500/50 w-[25%]" />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            );
          } else {
            return (
              <div className="bg-card/20 border border-dashed border-white/10 rounded-2xl p-12 flex flex-col items-center justify-center text-center space-y-4">
                <div className="w-16 h-16 rounded-full bg-white/5 flex items-center justify-center">
                  <Activity className="h-8 w-8 text-muted-foreground/40" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-white/40">No Monitored Positions</h3>
                  <p className="text-xs text-muted-foreground max-w-[280px]">Active trades with exit targets will appear here automatically when the bot is running.</p>
                </div>
              </div>
            );
          }
        })()}

        <Card className="bg-card/40 backdrop-blur-2xl border-white/5 shadow-2xl overflow-hidden rounded-2xl">
          <Table>
            <TableHeader>
              <TableRow className="border-white/5 hover:bg-white/[0.02]">
                <TableHead className="w-[40px]"></TableHead>
                <TableHead className="text-white/70 font-bold text-emerald-400">Asset</TableHead>
                <TableHead className="text-white/70 text-right">Price</TableHead>
                <TableHead className="text-white/70 text-right">Qty</TableHead>
                <TableHead className="text-white/70">Side</TableHead>
                <TableHead className="text-white/70 text-right">Market Value</TableHead>
                <TableHead className="text-white/70 text-right">Avg Entry</TableHead>
                <TableHead className="text-white/70 text-right">Cost Basis</TableHead>
                <TableHead className="text-white/70 text-right font-bold text-blue-400">Today's P/L (%)</TableHead>
                <TableHead className="text-white/70 text-right font-bold text-blue-400">Today's P/L ($)</TableHead>
                <TableHead className="text-white/70 text-right font-bold text-emerald-400">Total P/L (%)</TableHead>
                <TableHead className="text-white/70 text-right font-bold text-emerald-400">Total P/L ($)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {alpacaPositions.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={12} className="text-center text-muted-foreground py-8">
                    No active positions found.
                  </TableCell>
                </TableRow>
              ) : (
                alpacaPositions.map((pos, idx) => (
                  <TableRow key={pos.symbol || idx} className="border-white/5 hover:bg-white/[0.02]">
                    <TableCell className="text-center">
                      <div className="w-4 h-4 rounded border border-white/20" />
                    </TableCell>
                    <TableCell className="tracking-wide font-mono text-[11px] font-bold text-emerald-400 hover:underline cursor-pointer">
                      {pos.symbol}
                    </TableCell>
                    <TableCell className="font-mono text-[11px] text-right">
                      {fmtMoney(pos.current_price)}
                    </TableCell>
                    <TableCell className="text-[11px] font-mono text-right">{pos.qty}</TableCell>
                    <TableCell>
                      <span className="text-[10px] font-bold text-muted-foreground">
                        {pos.side?.charAt(0).toUpperCase() + pos.side?.slice(1)}
                      </span>
                    </TableCell>
                    <TableCell className="font-mono text-[11px] text-right">
                      {fmtMoney(pos.market_value)}
                    </TableCell>
                    <TableCell className="font-mono text-[11px] text-right">
                      {fmtMoney(pos.avg_entry_price)}
                    </TableCell>
                    <TableCell className="font-mono text-[11px] text-right">
                      {fmtMoney(pos.cost_basis)}
                    </TableCell>
                    <TableCell className="font-mono text-[11px] text-right">
                      <span className={cn(
                        "font-bold",
                        Number(pos.unrealized_intraday_pl) >= 0 ? "text-green-500" : "text-red-500"
                      )}>
                        {Number(pos.unrealized_intraday_pl) >= 0 ? '+' : ''}
                        {(Number(pos.unrealized_intraday_plpc) * 100).toFixed(2)}%
                      </span>
                    </TableCell>
                    <TableCell className="font-mono text-[11px] text-right">
                      <span className={cn(
                        "font-bold",
                        Number(pos.unrealized_intraday_pl) >= 0 ? "text-green-500" : "text-red-500"
                      )}>
                        {fmtMoney(pos.unrealized_intraday_pl)}
                      </span>
                    </TableCell>
                    <TableCell className="font-mono text-[11px] text-right">
                      <span className={cn(
                        "font-bold",
                        Number(pos.unrealized_pl) >= 0 ? "text-emerald-400" : "text-rose-400"
                      )}>
                        {Number(pos.unrealized_pl) >= 0 ? '+' : ''}
                        {(Number(pos.unrealized_plpc) * 100).toFixed(2)}%
                      </span>
                    </TableCell>
                    <TableCell className="font-mono text-[11px] text-right">
                      <span className={cn(
                        "font-black",
                        Number(pos.unrealized_pl) >= 0 ? "text-emerald-400" : "text-rose-400"
                      )}>
                        {fmtMoney(pos.unrealized_pl)}
                      </span>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </Card>
      </div>

    </div >
  );
}

function MetricCard({ title, value, change, icon: Icon }: any) {
  return (
    <div className="relative overflow-hidden bg-card/40 backdrop-blur-2xl border border-white/5 p-6 rounded-2xl shadow-xl hover:border-primary/50 hover:shadow-primary/10 hover:-translate-y-1 transition-all duration-300 group">
      {/* Subtle background glow */}
      <div className="absolute -right-6 -top-6 h-24 w-24 bg-primary/20 rounded-full blur-3xl group-hover:bg-primary/30 transition-colors" />

      <div className="relative z-10">
        <div className="flex items-center justify-between pb-4">
          <span className="text-sm font-medium text-muted-foreground group-hover:text-foreground/80 transition-colors">{title}</span>
          <div className="p-2 bg-white/5 rounded-xl group-hover:bg-primary/20 transition-colors">
            <Icon className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors" />
          </div>
        </div>
        <div className="flex items-end justify-between">
          <div className="text-3xl font-bold tracking-tight text-white/90">{value}</div>
          <div className="text-sm font-medium text-emerald-400 bg-emerald-400/10 px-2 py-0.5 rounded-md border border-emerald-400/20 mb-1">{change}</div>
        </div>
      </div>
    </div>
  )
}

function SignalItem({ symbol, direction, confidence, prob_bullish, prob_bearish, prob_neutral, strike_call, strike_put, time }: any) {
  const isBullish = direction === 'BULLISH';
  const colorClass = isBullish ? 'text-green-500 bg-green-500/10 border-green-500/20' :
    direction === 'BEARISH' ? 'text-red-500 bg-red-500/10 border-red-500/20' :
      direction === 'EXIT' ? 'text-amber-500 bg-amber-500/10 border-amber-500/20' :
        'text-gray-500 bg-gray-500/10 border-gray-500/20';

  return (
    <div className="group p-4 rounded-xl border border-white/5 bg-white/[0.02] hover:bg-white/[0.06] transition-all duration-300 cursor-pointer overflow-hidden relative">
      <div className="absolute left-0 top-0 bottom-0 w-1 bg-gradient-to-b opacity-0 group-hover:opacity-100 transition-opacity"
        style={{
          backgroundImage: isBullish ? 'linear-gradient(to bottom, transparent, #22c55e, transparent)' :
            direction === 'BEARISH' ? 'linear-gradient(to bottom, transparent, #ef4444, transparent)' :
              direction === 'EXIT' ? 'linear-gradient(to bottom, transparent, #f59e0b, transparent)' :
                'linear-gradient(to bottom, transparent, #9ca3af, transparent)'
        }} />

      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <span className="font-bold text-lg tracking-wide">{symbol}</span>
          <span className="text-xs text-muted-foreground border border-white/10 px-1.5 py-0.5 rounded bg-black/20">{time}</span>
        </div>
        <span className={`px-2.5 py-1 rounded-md text-xs font-bold border tracking-wider ${colorClass} shadow-lg`}>
          {direction}
        </span>
      </div>

      <div className="space-y-3">
        {/* Probability Bars */}
        <div className="space-y-1.5">
          <div className="flex justify-between text-[10px] uppercase font-bold tracking-tighter">
            <span className="text-emerald-500">Bullish {Math.round(prob_bullish * 100)}%</span>
            <span className="text-muted-foreground">Neutral {Math.round(prob_neutral * 100)}%</span>
            <span className="text-rose-500">Bearish {Math.round(prob_bearish * 100)}%</span>
          </div>
          <div className="h-1.5 w-full bg-white/5 rounded-full overflow-hidden flex">
            <div className="h-full bg-emerald-500" style={{ width: `${prob_bullish * 100}%` }} />
            <div className="h-full bg-white/10" style={{ width: `${prob_neutral * 100}%` }} />
            <div className="h-full bg-rose-500" style={{ width: `${prob_bearish * 100}%` }} />
          </div>
        </div>

        <div className="flex items-center justify-between text-xs">
          <span className="text-muted-foreground">Overall Confidence</span>
          <span className="font-bold text-primary">{Math.round(confidence * 100)}%</span>
        </div>

        {/* Strike Prices */}
        {(strike_call || strike_put) && (
          <div className="pt-2 border-t border-white/5 grid grid-cols-2 gap-2">
            <div className="flex flex-col">
              <span className="text-[9px] text-muted-foreground uppercase font-bold">Call Strike</span>
              <span className="text-emerald-400 font-mono text-xs">
                ${typeof strike_call === 'number' ? strike_call.toFixed(2) : Number(strike_call || 0).toFixed(2)}
              </span>
            </div>
            <div className="flex flex-col text-right">
              <span className="text-[9px] text-muted-foreground uppercase font-bold">Put Strike</span>
              <span className="text-rose-400 font-mono text-xs">
                ${typeof strike_put === 'number' ? strike_put.toFixed(2) : Number(strike_put || 0).toFixed(2)}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
