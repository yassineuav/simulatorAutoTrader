export default function JournalPage() {
    return (
        <div className="space-y-6">
            <div className="flex flex-col gap-1">
                <h1 className="text-3xl font-bold tracking-tight bg-gradient-to-r from-white to-white/60 bg-clip-text text-transparent">Trade Journal</h1>
                <p className="text-muted-foreground text-sm">Review your automatically logged trades</p>
            </div>

            <div className="bg-card/40 backdrop-blur-2xl p-12 rounded-2xl border border-white/5 shadow-2xl text-center relative overflow-hidden group">
                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-32 h-32 bg-primary/10 rounded-full blur-2xl group-hover:bg-primary/20 transition-colors duration-500" />
                <div className="relative z-10">
                    <p className="text-xl font-medium text-white/90">Journal Interface In Development</p>
                    <p className="text-sm mt-3 text-muted-foreground">Trades continue to be saved to the database automatically in the background.</p>
                </div>
            </div>
        </div>
    )
}
