'use client';

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BarChart2,
  ChevronDown,
  ChevronUp,
  FlaskConical,
  LayoutDashboard,
  Play,
  RotateCcw,
  Square,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { demoApi, gradingApi } from '@/lib/api';
import { useCaneIQStore } from '@/store';

type Speed    = 3 | 8 | 15;
type Scenario = 'normal' | 'premium' | 'quality_alert' | 'season_peak';

const SCENARIOS: { id: Scenario; label: string }[] = [
  { id: 'normal',        label: 'Normal Operations'   },
  { id: 'premium',       label: 'Premium Harvest Day' },
  { id: 'quality_alert', label: 'Quality Alert Day'   },
  { id: 'season_peak',   label: 'Mill Season Peak'    },
];

const SPEEDS: Speed[] = [3, 8, 15];

export default function DemoController() {
  const { isDemoMode, setActiveTruck, incrementUnreadAlerts } = useCaneIQStore();
  const [open,     setOpen]     = useState(false);
  const [autoSim,  setAutoSim]  = useState(false);
  const [speed,    setSpeed]    = useState<Speed>(8);
  const [scenario, setScenario] = useState<Scenario>('normal');
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const router = useRouter();

  // Auto-simulate with cleanup
  useEffect(() => {
    if (!autoSim) {
      if (intervalRef.current) clearInterval(intervalRef.current);
      return;
    }
    intervalRef.current = setInterval(async () => {
      try {
        const result = await gradingApi.simulate();
        setActiveTruck(result);
        toast.success(`${result.truck_id} — ${result.grade} (${result.pol_pct.toFixed(2)}% Pol)`, {
          duration: 2500,
          style: { background: '#111827', color: '#F9FAFB', border: '1px solid #374151' },
        });
      } catch { /* ignore — backend may be starting */ }
    }, speed * 1000);

    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [autoSim, speed, scenario, setActiveTruck]);

  // Stop simulation on unmount
  useEffect(() => () => { if (intervalRef.current) clearInterval(intervalRef.current); }, []);

  async function handleTriggerDrift() {
    try {
      await demoApi.triggerDrift();
      incrementUnreadAlerts();
      toast.success('Drift alert triggered — banner will appear on dashboard', {
        icon: '⚠️',
        duration: 3500,
        style: { background: '#111827', color: '#F9FAFB', border: '1px solid #92400e' },
      });
    } catch {
      // Still update local state even if backend is offline
      incrementUnreadAlerts();
      toast('Drift alert simulated (backend offline)', { icon: '⚠️', duration: 3000 });
    }
  }

  async function handleReset() {
    try {
      const res = await demoApi.reset();
      toast.success(`Demo reset — ${res.sessions_created} fresh sessions seeded`);
    } catch {
      toast.error('Reset failed — is the backend running?');
    }
  }

  if (!isDemoMode) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50">
      <AnimatePresence mode="wait">
        {!open ? (
          <motion.button
            key="badge"
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            onClick={() => setOpen(true)}
            className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/20 px-3 py-2 text-xs font-bold text-amber-400 shadow-lg transition-colors hover:bg-amber-500/30"
          >
            <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" />
            DEMO
            <ChevronUp className="h-3 w-3" />
          </motion.button>
        ) : (
          <motion.div
            key="panel"
            initial={{ opacity: 0, y: 16, scale: 0.95 }}
            animate={{ opacity: 1, y: 0,  scale: 1    }}
            exit={{    opacity: 0, y: 16, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 320, damping: 26 }}
            className="w-72 overflow-hidden rounded-xl border border-emerald-500/30 bg-[#0F1726] shadow-[0_0_30px_rgba(16,185,129,0.08)]"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-white/5 px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" />
                <span className="font-heading text-sm font-semibold text-white">
                  CaneIQ Demo Controller
                </span>
              </div>
              <button
                onClick={() => setOpen(false)}
                className="text-gray-500 transition-colors hover:text-gray-300"
              >
                <ChevronDown className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-4">
              {/* Auto-simulate toggle */}
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-gray-300">Auto-Simulate Arrivals</p>
                  <p className="text-[10px] text-gray-600">Trucks arrive every {speed}s</p>
                </div>
                <button
                  onClick={() => setAutoSim((v) => !v)}
                  className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    autoSim
                      ? 'border-emerald-500/30 bg-emerald-500/20 text-emerald-400'
                      : 'border-white/10 bg-white/5 text-gray-500'
                  }`}
                >
                  {autoSim
                    ? <><Square className="h-3 w-3" /> Stop</>
                    : <><Play  className="h-3 w-3" /> Start</>}
                </button>
              </div>

              {/* Speed buttons */}
              <div className="space-y-1.5">
                <p className="text-[10px] uppercase tracking-wider text-gray-600">Interval</p>
                <div className="flex gap-1">
                  {SPEEDS.map((s) => (
                    <button
                      key={s}
                      onClick={() => setSpeed(s)}
                      className={`flex-1 rounded-lg border py-1.5 text-xs font-semibold transition-colors ${
                        speed === s
                          ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-400'
                          : 'border-white/10 bg-white/5 text-gray-500 hover:text-gray-300'
                      }`}
                    >
                      {s}s
                    </button>
                  ))}
                </div>
              </div>

              {/* Scenario */}
              <div className="space-y-1.5">
                <p className="text-[10px] uppercase tracking-wider text-gray-600">Scenario</p>
                <select
                  value={scenario}
                  onChange={(e) => setScenario(e.target.value as Scenario)}
                  className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-gray-300 focus:border-emerald-500/50 focus:outline-none"
                >
                  {SCENARIOS.map((sc) => (
                    <option key={sc.id} value={sc.id}>{sc.label}</option>
                  ))}
                </select>
              </div>

              {/* Action buttons */}
              <div className="space-y-2">
                <button
                  onClick={handleTriggerDrift}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/15 py-2 text-xs font-semibold text-amber-400 transition-colors hover:bg-amber-500/25"
                >
                  <Zap className="h-3.5 w-3.5" /> Force Drift Alert
                </button>
                <button
                  onClick={handleReset}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-red-500/30 bg-transparent py-2 text-xs font-semibold text-red-400 transition-colors hover:bg-red-500/10"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Reset Demo Data
                </button>
              </div>

              {/* Quick nav */}
              <div className="border-t border-white/5 pt-3">
                <p className="mb-1.5 text-[10px] uppercase tracking-wider text-gray-600">Quick Nav</p>
                <div className="grid grid-cols-2 gap-1">
                  {[
                    { label: 'Dashboard', href: '/dashboard', Icon: LayoutDashboard },
                    { label: 'Grading',   href: '/grading',   Icon: FlaskConical    },
                    { label: 'ROI',       href: '/roi',       Icon: TrendingUp      },
                    { label: 'Analytics', href: '/analytics', Icon: BarChart2       },
                  ].map(({ label, href, Icon }) => (
                    <button
                      key={href}
                      onClick={() => router.push(href)}
                      className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-[10px] font-medium text-gray-400 transition-colors hover:border-white/20 hover:text-gray-200"
                    >
                      <Icon className="h-3 w-3" /> {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
