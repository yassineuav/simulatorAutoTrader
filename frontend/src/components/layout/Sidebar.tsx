'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
    LayoutDashboard,
    BrainCircuit,
    History,
    BookOpen,
    Settings,
    TrendingUp
} from 'lucide-react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

const navItems = [
    { name: 'Dashboard', href: '/', icon: LayoutDashboard },
    { name: 'Train Models', href: '/train', icon: BrainCircuit },
    { name: 'Backtest', href: '/backtest', icon: History },
    { name: 'Journal', href: '/journal', icon: BookOpen },
];

export function Sidebar() {
    const pathname = usePathname();

    return (
        <aside className="w-64 bg-card/50 backdrop-blur-2xl border-r border-white/5 h-screen flex flex-col fixed left-0 top-0 z-50 shadow-2xl">
            <div className="p-6 flex items-center gap-3 border-b border-white/5">
                <div className="p-2 bg-primary/10 rounded-lg">
                    <TrendingUp className="h-6 w-6 text-primary" />
                </div>
                <span className="font-bold text-xl tracking-tight bg-gradient-to-r from-primary to-blue-300 bg-clip-text text-transparent">
                    0DTE Alpha
                </span>
            </div>

            <nav className="flex-1 p-4 space-y-2">
                {navItems.map((item) => {
                    const Icon = item.icon;
                    const isActive = pathname === item.href;

                    return (
                        <Link
                            key={item.href}
                            href={item.href}
                            className={twMerge(
                                "flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all duration-300 group relative overflow-hidden",
                                isActive
                                    ? "bg-primary/10 text-primary border border-primary/20 shadow-[0_0_15px_rgba(59,130,246,0.1)]"
                                    : "text-muted-foreground hover:bg-white/5 hover:text-foreground hover:translate-x-1"
                            )}
                        >
                            {isActive && (
                                <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-8 bg-primary rounded-r-full" />
                            )}
                            <Icon className={twMerge(
                                "h-5 w-5 transition-transform duration-300",
                                !isActive && "group-hover:scale-110 text-muted-foreground/70 group-hover:text-foreground"
                            )} />
                            {item.name}
                        </Link>
                    );
                })}
            </nav>

            <div className="p-4 border-t border-white/5">
                <button className="flex items-center gap-3 px-4 py-3 w-full rounded-xl text-sm font-medium text-muted-foreground hover:bg-white/5 hover:text-foreground transition-all duration-300 group hover:translate-x-1">
                    <Settings className="h-5 w-5 text-muted-foreground/70 group-hover:text-foreground transition-transform duration-300 group-hover:rotate-45" />
                    Settings
                </button>
            </div>
        </aside>
    );
}
