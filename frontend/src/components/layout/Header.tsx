'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Bell, Compass, Plus, Search } from 'lucide-react';
import { useCaneIQStore } from '@/store';
import { gradingApi } from '@/lib/api';
import toast from 'react-hot-toast';

const PAGE_TITLES: Record<string, string> = {
  '/dashboard': 'Dashboard',
  '/grading':   'Live Grading',
  '/analytics': 'Analytics',
  '/roi':       'ROI Projection',
  '/alerts':    'Alerts',
  '/settings':  'Settings',
};

export default function Header() {
  const pathname    = usePathname();
  const [clock, setClock]   = useState('');
  const [loading, setLoading] = useState(false);

  const unreadAlerts    = useCaneIQStore((s) => s.unreadAlerts);
  const setActiveTruck  = useCaneIQStore((s) => s.setActiveTruck);
  const isDemoMode      = useCaneIQStore((s) => s.isDemoMode);
  const startTour       = useCaneIQStore((s) => s.startTour);

  // DM Mono clock — updates every second
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      setClock(
        now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
      );
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  const pageTitle = PAGE_TITLES[pathname] ?? 'CaneIQ';

  async function handleNewGrading() {
    setLoading(true);
    try {
      const result = await gradingApi.simulate();
      setActiveTruck(result);
      toast.success(`Truck ${result.truck_id} graded — ${result.grade} (${result.pol_pct.toFixed(2)}% Pol)`, {
        duration: 4000,
        style: { background: '#111827', color: '#F9FAFB', border: '1px solid #374151' },
      });
    } catch (err) {
      toast.error((err as Error).message ?? 'Simulation failed', {
        style: { background: '#111827', color: '#F9FAFB', border: '1px solid #374151' },
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <header className="fixed top-0 left-60 right-0 z-30 flex h-14 items-center justify-between border-b border-gray-800 bg-[#0d1117]/90 px-5 backdrop-blur-sm">

      {/* Left — page title */}
      <div className="flex items-center gap-3">
        <h1 className="font-heading text-[15px] font-semibold text-white">{pageTitle}</h1>
        {isDemoMode && (
          <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-400 ring-1 ring-amber-500/30">
            DEMO MODE
          </span>
        )}
      </div>

      {/* Right — actions */}
      <div className="flex items-center gap-2">

        {/* Search */}
        <div className="relative hidden sm:block">
          <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-500" />
          <input
            type="text"
            placeholder="Search trucks…"
            className="h-8 w-44 rounded-lg border border-gray-700 bg-gray-800/60 pl-8 pr-3 text-xs text-gray-300 placeholder-gray-600 focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600/50 transition-colors"
          />
        </div>

        {/* New Grading */}
        <button
          onClick={handleNewGrading}
          disabled={loading}
          className="btn-primary h-8 px-3 text-xs"
        >
          <Plus className="h-3.5 w-3.5" />
          {loading ? 'Grading…' : 'New Grading'}
        </button>

        {/* Take a Tour */}
        {isDemoMode && (
          <button
            onClick={startTour}
            title="Take a guided tour"
            className="btn-ghost h-8 px-2.5 text-xs gap-1.5 text-amber-400 border border-amber-500/30 hover:bg-amber-500/10"
          >
            <Compass className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Tour</span>
          </button>
        )}

        {/* Bell */}
        <button className="relative btn-ghost h-8 w-8 justify-center p-0">
          <Bell className="h-4 w-4" />
          {unreadAlerts > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[9px] font-bold text-white">
              {unreadAlerts > 9 ? '9+' : unreadAlerts}
            </span>
          )}
        </button>

        {/* Clock — DM Mono */}
        <span className="font-mono hidden lg:block text-xs tabular-nums text-gray-400 select-none w-20 text-right">
          {clock}
        </span>

        {/* Avatar */}
        <div className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-600/30 ring-1 ring-emerald-600/40 text-[11px] font-bold text-emerald-400">
          SM
        </div>
        <span className="hidden md:block text-xs text-gray-400">Shift Manager</span>
      </div>
    </header>
  );
}
