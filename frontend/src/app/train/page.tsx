"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Loader2, CheckCircle2, AlertCircle, Trash2, Database } from "lucide-react"

interface TrainingMetrics {
    accuracy: number
    precision: number
    recall: number
    auc: number
}

interface TrainingResult {
    continuation: { model_id: number } & TrainingMetrics
    reversal: { model_id: number } & TrainingMetrics
}

export default function TrainPage() {
    const [symbol, setSymbol] = useState("SPY")
    const [timeframe, setTimeframe] = useState("5m")
    const [loading, setLoading] = useState(false)
    const [result, setResult] = useState<TrainingResult | null>(null)
    const [error, setError] = useState<string | null>(null)

    // Management State
    const [models, setModels] = useState<any[]>([])
    const [loadingModels, setLoadingModels] = useState(true)
    const [selectedSymbolFilter, setSelectedSymbolFilter] = useState<string | null>(null)
    const [deletingId, setDeletingId] = useState<number | null>(null)

    const fetchModels = async () => {
        setLoadingModels(true)
        try {
            const response = await fetch("http://localhost:8000/api/ml/models/")
            if (response.ok) {
                const data = await response.json()
                // Handle Django REST paginated responses
                setModels(data.results ? data.results : data)
            }
        } catch (err) {
            console.error("Failed to fetch models", err)
        } finally {
            setLoadingModels(false)
        }
    }

    // Initial Fetch
    useEffect(() => {
        fetchModels()
    }, [])

    const handleDeleteModel = async (id: number) => {
        setDeletingId(id)
        try {
            const response = await fetch(`http://localhost:8000/api/ml/models/${id}/`, {
                method: 'DELETE'
            })
            if (response.ok) {
                setModels(models.filter(m => m.id !== id))
            } else {
                alert("Failed to delete model.")
            }
        } catch (err) {
            console.error("Failed to delete model", err)
        } finally {
            setDeletingId(null)
        }
    }

    const handleTrain = async () => {
        setLoading(true)
        setError(null)
        setResult(null)

        try {
            const response = await fetch("http://localhost:8000/api/ml/train/", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({ symbol, timeframe }),
            })

            const data = await response.json()

            if (!response.ok) {
                throw new Error(data.error || "Failed to train models")
            }

            setResult(data)
            // Refresh models list after successful training
            fetchModels()
        } catch (err: any) {
            setError(err.message || "An unexpected error occurred")
        } finally {
            setLoading(false)
        }
    }

    // Extract unique symbols from the fetched models
    const uniqueSymbols = Array.from(new Set(models.map(m => m.symbol_name).filter(Boolean))) as string[];

    // Filter models based on selection
    const displayedModels = selectedSymbolFilter
        ? models.filter(m => m.symbol_name === selectedSymbolFilter)
        : models;

    const MetricsDisplay = ({ title, metrics }: { title: string, metrics: TrainingMetrics }) => (
        <Card className="bg-card/40 backdrop-blur-2xl border-white/5 shadow-xl hover:-translate-y-1 transition-transform duration-300 relative overflow-hidden group">
            <div className="absolute -right-4 -top-4 w-16 h-16 bg-primary/10 rounded-full blur-xl group-hover:bg-primary/20 transition-colors" />
            <CardHeader className="pb-4 border-b border-white/5">
                <CardTitle className="text-lg text-white/90">{title}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 pt-4">
                <div className="flex justify-between items-center p-2 rounded-lg hover:bg-white/[0.02] transition-colors">
                    <span className="text-muted-foreground text-sm">Accuracy:</span>
                    <span className="font-mono font-bold text-white/90">{(metrics.accuracy * 100).toFixed(2)}%</span>
                </div>
                <div className="flex justify-between items-center p-2 rounded-lg hover:bg-white/[0.02] transition-colors">
                    <span className="text-muted-foreground text-sm">Precision:</span>
                    <span className="font-mono font-bold text-white/90">{(metrics.precision * 100).toFixed(2)}%</span>
                </div>
                <div className="flex justify-between items-center p-2 rounded-lg hover:bg-white/[0.02] transition-colors">
                    <span className="text-muted-foreground text-sm">Recall:</span>
                    <span className="font-mono font-bold text-white/90">{(metrics.recall * 100).toFixed(2)}%</span>
                </div>
                <div className="flex justify-between items-center p-2 rounded-lg hover:bg-white/[0.02] transition-colors">
                    <span className="text-muted-foreground text-sm">AUC Score:</span>
                    <span className="font-mono font-bold text-primary">{metrics.auc.toFixed(4)}</span>
                </div>
            </CardContent>
        </Card>
    )

    return (
        <div className="container mx-auto p-6 max-w-4xl space-y-8">
            <div className="space-y-2">
                <h1 className="text-3xl font-bold tracking-tight bg-gradient-to-r from-white to-white/60 bg-clip-text text-transparent">Train AI Models</h1>
                <p className="text-muted-foreground">
                    Train continuation and reversal models for specific symbols and timeframes.
                </p>
            </div>

            <Card className="bg-card/40 backdrop-blur-2xl border-white/5 shadow-2xl relative overflow-hidden">
                <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-purple-500 to-primary opacity-80" />
                <CardHeader className="pb-4">
                    <CardTitle className="text-lg">Configuration</CardTitle>
                    <CardDescription>Select parameters for model training</CardDescription>
                </CardHeader>
                <CardContent className="space-y-6 pt-2">
                    <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                            <Label htmlFor="symbol">Symbol</Label>
                            <Input
                                id="symbol"
                                value={symbol}
                                onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                                placeholder="e.g. SPY"
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="timeframe">Timeframe</Label>
                            <Select value={timeframe} onValueChange={setTimeframe}>
                                <SelectTrigger id="timeframe">
                                    <SelectValue placeholder="Select timeframe" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="1m">1 Minute</SelectItem>
                                    <SelectItem value="5m">5 Minutes</SelectItem>
                                    <SelectItem value="15m">15 Minutes</SelectItem>
                                    <SelectItem value="1h">1 Hour</SelectItem>
                                    <SelectItem value="1d">1 Day</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    <Button
                        onClick={handleTrain}
                        disabled={loading}
                        className="w-full relative overflow-hidden group bg-primary/90 hover:bg-primary text-primary-foreground shadow-[0_0_20px_rgba(59,130,246,0.2)] hover:shadow-[0_0_25px_rgba(59,130,246,0.4)] transition-all duration-300 h-12 text-md font-medium"
                        size="lg"
                    >
                        <div className="absolute inset-0 w-full h-full bg-gradient-to-r from-transparent via-white/10 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-1000 ease-in-out" />
                        {loading ? (
                            <div className="flex items-center gap-2">
                                <Loader2 className="h-5 w-5 animate-spin" />
                                <span>Training Models...</span>
                            </div>
                        ) : (
                            "Start Training"
                        )}
                    </Button>
                </CardContent>
            </Card>

            {error && (
                <Alert className="bg-red-500/10 border-red-500/20 text-red-500 backdrop-blur-sm shadow-xl">
                    <AlertCircle className="h-4 w-4" />
                    <AlertTitle>Training Error</AlertTitle>
                    <AlertDescription>{error}</AlertDescription>
                </Alert>
            )}

            {result && (
                <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
                    <Alert className="bg-emerald-500/10 border-emerald-500/20 text-emerald-500 backdrop-blur-sm shadow-xl">
                        <CheckCircle2 className="h-4 w-4" />
                        <AlertTitle>Training Complete</AlertTitle>
                        <AlertDescription>
                            Successfully trained and deployed new models for <span className="font-bold">{symbol}</span> ({timeframe}).
                        </AlertDescription>
                    </Alert>

                    <div className="grid md:grid-cols-2 gap-6">
                        <MetricsDisplay
                            title="Continuation Model (Trend Following)"
                            metrics={result.continuation}
                        />
                        <MetricsDisplay
                            title="Reversal Model (Mean Reversion)"
                            metrics={result.reversal}
                        />
                    </div>
                </div>
            )}

            {/* Models Management Section */}
            <div className="pt-8 border-t border-white/10 space-y-6">
                <div className="flex items-center gap-2">
                    <Database className="h-5 w-5 text-primary" />
                    <h2 className="text-2xl font-bold tracking-tight text-white/90">Managed Models</h2>
                </div>

                {/* Horizontal Symbol Filters */}
                {uniqueSymbols.length > 0 && (
                    <div className="flex flex-wrap gap-2 pb-2">
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setSelectedSymbolFilter(null)}
                            className={!selectedSymbolFilter ? "bg-primary text-white border-primary" : "bg-card/40 border-white/10 text-muted-foreground hover:text-white hover:bg-white/10"}
                        >
                            All Symbols
                        </Button>
                        {uniqueSymbols.map(sym => (
                            <Button
                                key={sym}
                                variant="outline"
                                size="sm"
                                onClick={() => setSelectedSymbolFilter(sym)}
                                className={selectedSymbolFilter === sym ? "bg-primary text-white border-primary" : "bg-card/40 border-white/10 text-muted-foreground hover:text-white hover:bg-white/10"}
                            >
                                {sym}
                            </Button>
                        ))}
                    </div>
                )}

                {/* Models Grid */}
                {loadingModels ? (
                    <div className="flex justify-center p-8"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>
                ) : displayedModels.length === 0 ? (
                    <div className="text-center p-8 bg-card/20 rounded-xl border border-white/5 text-muted-foreground">
                        No trained models found.
                    </div>
                ) : (
                    <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {displayedModels.map((model) => (
                            <Card key={model.id} className="bg-card/40 backdrop-blur-md border-white/5 hover:border-white/20 transition-all group relative overflow-hidden">
                                {model.is_active && <div className="absolute top-0 left-0 w-1 h-full bg-emerald-500 rounded-l-xl" />}
                                <CardHeader className="pb-2 pt-4 flex flex-row items-start justify-between">
                                    <div>
                                        <CardTitle className="text-lg flex items-center gap-2">
                                            {model.symbol_name}
                                            <span className="text-xs font-normal px-2 py-0.5 rounded-md bg-white/10 text-white/80">{model.timeframe}</span>
                                        </CardTitle>
                                        <CardDescription className="text-xs mt-1">
                                            {model.model_type} • {new Date(model.created_at).toLocaleDateString()}
                                        </CardDescription>
                                    </div>
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        onClick={() => handleDeleteModel(model.id)}
                                        disabled={deletingId === model.id}
                                        className="h-8 w-8 text-muted-foreground hover:text-red-400 hover:bg-red-400/10 -mt-2 -mr-2"
                                    >
                                        {deletingId === model.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                                    </Button>
                                </CardHeader>
                                <CardContent className="pb-4">
                                    <div className="grid grid-cols-2 gap-y-2 gap-x-4 text-sm mt-2">
                                        <div className="flex flex-col">
                                            <span className="text-muted-foreground text-xs">Accuracy</span>
                                            <span className="font-medium text-white/90">{(model.accuracy * 100).toFixed(1)}%</span>
                                        </div>
                                        <div className="flex flex-col">
                                            <span className="text-muted-foreground text-xs">Status</span>
                                            <span className={model.is_active ? "text-emerald-400 font-medium" : "text-muted-foreground"}>
                                                {model.is_active ? "Active" : "Archived"}
                                            </span>
                                        </div>
                                        <div className="flex flex-col">
                                            <span className="text-muted-foreground text-xs">AUC Score</span>
                                            <span className="font-medium text-white/90">{model.auc_score?.toFixed(3) || 'N/A'}</span>
                                        </div>
                                    </div>
                                </CardContent>
                            </Card>
                        ))}
                    </div>
                )}
            </div>
        </div>
    )
}
