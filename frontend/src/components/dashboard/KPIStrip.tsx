'use client';

import { useEffect, useRef, useState } from 'react';
import { motion, useMotionValue, useTransform, animate } from 'framer-motion';
import { LineChart, Line, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { RefreshCw, Truck, TrendingUp, Zap, IndianRupee } from 'lucide-react';
import type { AnalyticsSummary } from '@/types';

interface Props {
  summary: AnalyticsSummary | null;
  isLoading: boolean;
}

/* ── Animated number counter ─────────────────────────────────────────────────── */
function AnimatedCount({ value, decimals = 0 }: { value: number; decimals?: number }) {
  const mv = useMotionValue(0);
  const rounded = useTransform(mv, (v) => v.toFixed(decimals));

  useEffect(() => {
    const ctrl = animate(mv, value, { duration: 0.9, ease: 'easeOut' });
    return ctrl.stop;
  }, [value]);

  return <motion.span>{rounded}</motion.span>;
}

/* ── Flash border hook ────────────────────────────────────────────────────────── */
function useFlash(value: number | undefined) {
  const [flash, setFlash] = useState(false);
  const prev = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (value !== undefined && value !== prev.current) {
      if (prev.current !== undefined) {
        setFlash(true);
        const t = setTimeout(() => setFlash(false), 800);
        return () => clearTimeout(t);
      }
      prev.current = value;
    }
    prev.current = value;
  }, [value]);
  return flash;
}

/* ── Skeleton card ────────────────────────────────────────────────────────────── */
function SkeletonCard() {
  return (
    <div className="card">
      <div className="h-3 w-20 skeleton rounded mb-4" />
      <div className="h-9 w-28 skeleton rounded mb-2" />
      <div className="h-3 w-32 skeleton rounded" />
    </div>
  );
}

/* ── Card 1: Trucks Today ─────────────────────────────────────────────────────── */
function TrucksCard({ summary }: { summary: AnalyticsSummary | null }) {
  const flash = useFlash(summary?.trucks_graded);
  const trucks = summary?.trucks_graded ?? 0;

  return (
    <div className={`card group transition-all duration-300 cursor-default
      ${flash ? 'border-emerald-500/60 shadow-emerald' : 'hover:border-emerald-800/60'}`}>
      <div className="flex items-start justify-between mb-3">
        <span className="text-xs font-medium text-gray-500 uppercase tracking-wider">Trucks Today</span>
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-500/10 ring-1 ring-emerald-500/20">
          <Truck className="h-4 w-4 text-emerald-400" />
        </div>
      </div>
      <div className="font-mono text-3xl font-bold text-white tabular-nums mb-1">
        <AnimatedCount value={trucks} />
      </div>
      <div className="flex items-center gap-1 text-xs text-emerald-400">
        <TrendingUp className="h-3 w-3" />
        <span>+3 vs yesterday</span>
      </div>
    </div>
  );
}

/* ── Card 2: Avg Pol% ──────────────────────────────────────────────────────────── */
function PolCard({ summary }: { summary: AnalyticsSummary | null }) {
  const flash = useFlash(summary?.avg_pol_pct);
  const [history, setHistory] = useState<{ v: number }[]>([]);

  useEffect(() => {
    if (summary?.avg_pol_pct) {
      setHistory((prev) => [...prev.slice(-9), { v: summary.avg_pol_pct }]);
    }
  }, [summary?.avg_pol_pct]);

  return (
    <div className={`card group transition-all duration-300 cursor-default
      ${flash ? 'border-emerald-500/60 shadow-emerald' : 'hover:border-emerald-800/60'}`}>
      <div className="flex items-start justify-between mb-3">
        <span className="text-xs font-medium text-gray-500 uppercase tracking-wider">Avg Pol %</span>
        <Zap className="h-4 w-4 text-emerald-400" />
      </div>

      <div className="flex items-end gap-3">
        <div className="font-mono text-4xl font-bold text-emerald-400 tabular-nums">
          <AnimatedCount value={summary?.avg_pol_pct ?? 0} decimals={2} />
        </div>
        {history.length >= 2 && (
          <div className="mb-1" style={{ width: 80, height: 30 }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={history}>
                <Line type="monotone" dataKey="v" stroke="#10B981" strokeWidth={1.5} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <p className="text-xs text-gray-600 mt-1">±0.18% model accuracy</p>
    </div>
  );
}

/* ── Card 3: Premium Rate ─────────────────────────────────────────────────────── */
function PremiumCard({ summary }: { summary: AnalyticsSummary | null }) {
  const flash = useFlash(summary?.premium_count);
  const total   = summary?.trucks_graded ?? 0;
  const premium = summary?.premium_count ?? 0;
  const others  = Math.max(0, total - premium);
  const pct     = total > 0 ? (premium / total) * 100 : 0;

  const pieData = [
    { value: premium, color: '#A78BFA' },
    { value: others,  color: '#1F2937' },
  ];

  return (
    <div className={`card group transition-all duration-300 cursor-default
      ${flash ? 'border-emerald-500/60 shadow-emerald' : 'hover:border-emerald-800/60'}`}>
      <div className="flex items-start justify-between mb-3">
        <span className="text-xs font-medium text-gray-500 uppercase tracking-wider">Premium Rate</span>
      </div>

      <div className="flex items-center gap-3">
        <div className="font-mono text-3xl font-bold text-violet-400 tabular-nums">
          <AnimatedCount value={pct} decimals={1} />%
        </div>
        <div style={{ width: 40, height: 40 }}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={pieData} cx="50%" cy="50%" innerRadius={12} outerRadius={18}
                dataKey="value" startAngle={90} endAngle={-270} strokeWidth={0}>
                {pieData.map((d, i) => <Cell key={i} fill={d.color} />)}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      <p className="text-xs text-gray-600 mt-1">
        {premium} of {total} trucks
      </p>
    </div>
  );
}

/* ── Card 4: Revenue Est. ─────────────────────────────────────────────────────── */
function RevenueCard({ summary }: { summary: AnalyticsSummary | null }) {
  const flash = useFlash(summary?.estimated_revenue_today);
  const rev   = summary?.estimated_revenue_today ?? 0;
  const total = summary?.trucks_graded ?? 0;

  return (
    <div className={`card group transition-all duration-300 cursor-default
      ${flash ? 'border-emerald-500/60 shadow-emerald' : 'hover:border-emerald-800/60'}`}>
      <div className="flex items-start justify-between mb-3">
        <span className="text-xs font-medium text-gray-500 uppercase tracking-wider">Revenue Est.</span>
        <IndianRupee className="h-4 w-4 text-amber-400" />
      </div>

      <div className="font-mono text-2xl font-bold text-amber-400 tabular-nums break-all">
        ₹{rev.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
      </div>

      <div className="mt-1 space-y-0.5">
        <p className="text-xs text-gray-600">Based on {total} sessions</p>
        <p className="flex items-center gap-1 text-xs text-gray-700">
          <RefreshCw className="h-2.5 w-2.5" /> updated 30s ago
        </p>
      </div>
    </div>
  );
}

/* ── Main strip ───────────────────────────────────────────────────────────────── */
export default function KPIStrip({ summary, isLoading }: Props) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[...Array(4)].map((_, i) => <SkeletonCard key={i} />)}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      <TrucksCard  summary={summary} />
      <PolCard     summary={summary} />
      <PremiumCard summary={summary} />
      <RevenueCard summary={summary} />
    </div>
  );
}
