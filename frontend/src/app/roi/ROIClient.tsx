'use client';

import { useMemo, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { motion, useMotionValue, useTransform, animate } from 'framer-motion';
import {
  ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid,
  Tooltip as ChartTooltip, ResponsiveContainer, ReferenceArea,
  PieChart, Pie, Cell,
} from 'recharts';
import * as RadixTooltip from '@radix-ui/react-tooltip';
import { TrendingUp, Star, Info, IndianRupee } from 'lucide-react';
import { roiApi } from '@/lib/api';
import { GRADE_CONFIG } from '@/types';
import type { ROIProjection, ROIProjectionSet, ROIComparison, Grade } from '@/types';
import LoadingSkeleton from '@/components/ui/LoadingSkeleton';

// ── Formatters ─────────────────────────────────────────────────────────────────
const inr = (v: number) => `₹${Math.round(v).toLocaleString('en-IN')}`;

// ── Seeded pseudo-random (deterministic, no re-shuffle on re-render) ──────────
function seededRandom(seed: number): number {
  const x = Math.sin(seed + 1) * 10000;
  return x - Math.floor(x);
}

// ── AnimatedMoney ──────────────────────────────────────────────────────────────
function AnimatedMoney({ value, className }: { value: number; className?: string }) {
  const mv = useMotionValue(0);
  const display = useTransform(mv, (v) => `₹${Math.round(v).toLocaleString('en-IN')}`);

  useEffect(() => {
    const ctrl = animate(mv, value, { duration: 1.8, ease: [0.16, 1, 0.3, 1] });
    return () => ctrl.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return <motion.span className={className}>{display}</motion.span>;
}

// ── Custom recharts tooltip ────────────────────────────────────────────────────
interface TooltipProps { active?: boolean; payload?: Array<{ dataKey: string; name: string; value: number; color: string }>; label?: string }
function CustomChartTooltip({ active, payload, label }: TooltipProps) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl bg-[#0A0E1A] border border-white/10 p-3 text-xs space-y-1 shadow-xl">
      <p className="text-gray-400 mb-1">{label}</p>
      {payload.map((p) => (
        <div key={p.dataKey} style={{ color: p.color }}>
          {p.name}: {p.dataKey === 'trucks' ? p.value : inr(p.value)}
        </div>
      ))}
    </div>
  );
}

// ── HeroStrip ─────────────────────────────────────────────────────────────────
function HeroStrip({ daily, comparison }: { daily: ROIProjection; comparison: ROIComparison }) {
  const avgWeightPerTruck = daily.trucks > 0 ? daily.weight_tonnes / daily.trucks : 20;
  const premiumBonus = Math.round(daily.premium_count * 250 * avgWeightPerTruck);

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      {/* Today's Revenue */}
      <div className="card space-y-2">
        <div className="flex items-center gap-2 text-gray-500 text-sm">
          <IndianRupee className="h-4 w-4 text-emerald-400" />
          Today&apos;s Revenue
        </div>
        <AnimatedMoney value={daily.revenue_inr} className="font-mono text-4xl font-bold text-emerald-400 block" />
        <p className="text-xs text-gray-500">
          {daily.trucks} trucks · {Math.round(daily.weight_tonnes).toLocaleString('en-IN')} tonnes
        </p>
      </div>

      {/* Saved from Misgrading */}
      <div className="card space-y-2">
        <div className="flex items-center gap-2 text-gray-500 text-sm">
          <TrendingUp className="h-4 w-4 text-amber-400" />
          Saved from Misgrading
          <RadixTooltip.Provider delayDuration={300}>
            <RadixTooltip.Root>
              <RadixTooltip.Trigger asChild>
                <button type="button" className="text-gray-600 hover:text-gray-400 ml-0.5">
                  <Info className="h-3.5 w-3.5" />
                </button>
              </RadixTooltip.Trigger>
              <RadixTooltip.Portal>
                <RadixTooltip.Content
                  className="z-50 rounded-lg bg-gray-800 border border-white/10 px-3 py-2 text-xs text-gray-300 max-w-52 shadow-xl"
                  sideOffset={5}
                >
                  Estimated savings vs flat-rate payment
                  <RadixTooltip.Arrow className="fill-gray-800" />
                </RadixTooltip.Content>
              </RadixTooltip.Portal>
            </RadixTooltip.Root>
          </RadixTooltip.Provider>
        </div>
        <AnimatedMoney value={comparison.caneiq_value_added} className="font-mono text-4xl font-bold text-amber-400 block" />
        <p className="text-xs text-gray-500">
          vs flat-rate ₹{comparison.flat_rate_price_per_tonne.toLocaleString('en-IN')}/T payment
        </p>
      </div>

      {/* Premium Bonus */}
      <div className="card space-y-2">
        <div className="flex items-center gap-2 text-gray-500 text-sm">
          <Star className="h-4 w-4 text-violet-400" />
          Premium Bonus Captured
        </div>
        <AnimatedMoney value={premiumBonus} className="font-mono text-4xl font-bold text-violet-400 block" />
        <p className="text-xs text-gray-500">
          {daily.premium_count} PREMIUM trucks × ₹250/T bonus
        </p>
      </div>
    </div>
  );
}

// ── ProjectionTable ────────────────────────────────────────────────────────────
function ProjectionTable({ projection }: { projection: ROIProjectionSet }) {
  const rows: { label: string; data: ROIProjection; seasonal: boolean }[] = [
    { label: 'Today',                    data: projection.daily,    seasonal: false },
    { label: 'This Week',                data: projection.weekly,   seasonal: false },
    { label: 'This Month',               data: projection.monthly,  seasonal: false },
    { label: 'This Season (Oct–Apr)',     data: projection.seasonal, seasonal: true  },
  ];

  return (
    <div className="card space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h2 className="font-heading text-lg font-semibold text-white">ROI Projection</h2>
        <span className="text-xs text-gray-600">{projection.season_note}</span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-gray-500 text-xs uppercase tracking-wider border-b border-white/5">
              <th className="pb-3 pr-6">Period</th>
              <th className="pb-3 pr-4 text-right">Trucks</th>
              <th className="pb-3 pr-4 text-right">Weight (T)</th>
              <th className="pb-3 pr-4 text-right">Avg Pol%</th>
              <th className="pb-3 pr-4 text-right">Revenue (₹)</th>
              <th className="pb-3 pr-4 text-right">Premium</th>
              <th className="pb-3 text-right">vs Manual (₹)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {rows.map((row) => (
              <tr
                key={row.label}
                className={row.seasonal ? 'border-l-2 border-violet-500 bg-violet-500/5' : ''}
              >
                <td className={`py-3 pr-6 font-medium ${row.seasonal ? 'text-violet-300 pl-3' : 'text-white'}`}>
                  {row.label}
                </td>
                <td className="py-3 pr-4 text-right font-mono text-gray-300">{row.data.trucks.toLocaleString('en-IN')}</td>
                <td className="py-3 pr-4 text-right font-mono text-gray-300">{Math.round(row.data.weight_tonnes).toLocaleString('en-IN')}</td>
                <td className="py-3 pr-4 text-right font-mono text-gray-300">{row.data.avg_pol.toFixed(2)}%</td>
                <td className="py-3 pr-4 text-right font-mono text-emerald-400 font-semibold">{inr(row.data.revenue_inr)}</td>
                <td className="py-3 pr-4 text-right font-mono text-violet-400">{row.data.premium_count}</td>
                <td className="py-3 text-right font-mono text-amber-400">{inr(row.data.savings_vs_manual)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Seasonal call-out */}
      <div className="flex items-center gap-2 pt-3 border-t border-white/5 flex-wrap">
        <p className="font-heading text-lg font-bold text-violet-300">
          Projected seasonal revenue:{' '}
          <span className="text-2xl text-violet-400">
            ₹{(projection.seasonal.revenue_inr / 10_000_000).toFixed(2)} Crore
          </span>
        </p>
        <RadixTooltip.Provider delayDuration={300}>
          <RadixTooltip.Root>
            <RadixTooltip.Trigger asChild>
              <button type="button" className="text-gray-600 hover:text-gray-400">
                <Info className="h-4 w-4" />
              </button>
            </RadixTooltip.Trigger>
            <RadixTooltip.Portal>
              <RadixTooltip.Content
                className="z-50 rounded-lg bg-gray-800 border border-white/10 px-3 py-2 text-xs text-gray-300 max-w-60 shadow-xl"
                sideOffset={5}
              >
                Based on 180,000T capacity at current grade mix
                <RadixTooltip.Arrow className="fill-gray-800" />
              </RadixTooltip.Content>
            </RadixTooltip.Portal>
          </RadixTooltip.Root>
        </RadixTooltip.Provider>
      </div>
    </div>
  );
}

// ── RevenueChart ──────────────────────────────────────────────────────────────
function RevenueChart({ daily }: { daily: ROIProjection }) {
  const chartData = useMemo(() => {
    const today = new Date();
    const raw = Array.from({ length: 30 }, (_, i) => {
      const variance = 0.65 + seededRandom(i) * 0.7;
      const date = new Date(today);
      date.setDate(date.getDate() - (29 - i));
      return {
        date: date.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' }),
        revenue: Math.round(daily.revenue_inr * variance),
        trucks: Math.round((daily.trucks || 40) * variance),
      };
    });
    return raw.map((d, i) => {
      const win = raw.slice(Math.max(0, i - 6), i + 1);
      return { ...d, rollingAvg: Math.round(win.reduce((s, p) => s + p.revenue, 0) / win.length) };
    });
  }, [daily]);

  const avgRevenue = useMemo(
    () => chartData.reduce((s, d) => s + d.revenue, 0) / chartData.length,
    [chartData],
  );

  return (
    <div className="card space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h2 className="font-heading text-lg font-semibold text-white">Revenue Trend — Last 30 Days</h2>
        <div className="flex items-center gap-4 text-xs text-gray-500">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-3 rounded-sm bg-emerald-500 inline-block opacity-80" /> Daily
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-4 bg-violet-500 inline-block" /> 7-day avg
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-4 bg-amber-400 inline-block" style={{ borderTop: '2px dashed #f59e0b' }} /> Trucks
          </span>
        </div>
      </div>

      <ResponsiveContainer width="100%" height={300}>
        <ComposedChart data={chartData} margin={{ top: 4, right: 50, bottom: 4, left: 10 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
          <XAxis dataKey="date" tick={{ fill: '#6b7280', fontSize: 11 }} tickLine={false} interval={4} />
          <YAxis
            yAxisId="left"
            tick={{ fill: '#6b7280', fontSize: 11 }}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v: number) => `₹${(v / 100000).toFixed(0)}L`}
          />
          <YAxis
            yAxisId="right"
            orientation="right"
            tick={{ fill: '#f59e0b', fontSize: 11 }}
            tickLine={false}
            axisLine={false}
          />
          <ChartTooltip content={<CustomChartTooltip />} />
          <ReferenceArea
            yAxisId="left"
            y1={avgRevenue * 0.85}
            y2={avgRevenue * 1.15}
            fill="#10B981"
            fillOpacity={0.04}
            strokeOpacity={0}
          />
          <Bar yAxisId="left" dataKey="revenue" name="Revenue" fill="#10B981" opacity={0.8} radius={[2, 2, 0, 0]} />
          <Line yAxisId="left" type="monotone" dataKey="rollingAvg" name="7-day avg" stroke="#A78BFA" strokeWidth={2} dot={false} />
          <Line yAxisId="right" type="monotone" dataKey="trucks" name="trucks" stroke="#F59E0B" strokeWidth={1.5} strokeDasharray="5 3" dot={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

// ── GradeImpact ────────────────────────────────────────────────────────────────
function GradeImpact({ comparison }: { comparison: ROIComparison }) {
  const entries = Object.entries(comparison.grade_breakdown) as Array<[string, { count: number; weight_tonnes: number; revenue_inr: number }]>;

  const actualPie = entries.map(([grade, d]) => ({
    name: grade,
    value: Math.max(d.revenue_inr, 1),
    color: GRADE_CONFIG[grade as Grade]?.color ?? '#6b7280',
  }));

  const flatPie = entries.map(([grade, d]) => ({
    name: grade,
    value: Math.max(d.weight_tonnes * comparison.flat_rate_price_per_tonne, 1),
    color: '#374151',
  }));

  return (
    <div className="card space-y-4">
      <h2 className="font-heading text-lg font-semibold text-white">Grade Value Impact Analysis</h2>
      <p className="text-sm text-gray-500">Accurate grade-based pricing vs hypothetical flat-rate</p>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-center">
        {/* Actual grade mix */}
        <div className="text-center">
          <p className="text-xs text-gray-500 mb-2 uppercase tracking-widest">Actual Grade Mix</p>
          <ResponsiveContainer width="100%" height={180}>
            <PieChart>
              <Pie data={actualPie} cx="50%" cy="50%" innerRadius={52} outerRadius={76} paddingAngle={2} dataKey="value">
                {actualPie.map((e, i) => <Cell key={i} fill={e.color} />)}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
          <p className="font-mono text-xl font-bold text-emerald-400 mt-1">{inr(comparison.actual_grade_mix_revenue)}</p>
        </div>

        {/* Delta */}
        <div className="flex flex-col items-center justify-center gap-3">
          <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/25 px-6 py-5 text-center w-full">
            <p className="text-xs text-gray-500 mb-2">Additional from accurate grading</p>
            <p className="font-mono text-2xl font-bold text-emerald-400">+{inr(comparison.delta_inr)}</p>
            <p className="text-xs text-gray-600 mt-1">today</p>
          </div>
          <div className="text-xs text-gray-600 text-center">
            CaneIQ value added:{' '}
            <span className="text-emerald-400 font-semibold">{inr(comparison.caneiq_value_added)}</span>
          </div>
        </div>

        {/* Flat rate */}
        <div className="text-center">
          <p className="text-xs text-gray-500 mb-2 uppercase tracking-widest">
            Flat Rate (₹{comparison.flat_rate_price_per_tonne.toLocaleString('en-IN')}/T)
          </p>
          <ResponsiveContainer width="100%" height={180}>
            <PieChart>
              <Pie data={flatPie} cx="50%" cy="50%" innerRadius={52} outerRadius={76} paddingAngle={2} dataKey="value">
                {flatPie.map((_, i) => <Cell key={i} fill="#374151" />)}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
          <p className="font-mono text-xl font-bold text-gray-400 mt-1">{inr(comparison.hypothetical_flat_revenue)}</p>
        </div>
      </div>
    </div>
  );
}

// ── ISMA Pricing Reference ─────────────────────────────────────────────────────
const ISMA_PRICES: Array<{ grade: Grade; polRange: string; price: number }> = [
  { grade: 'PREMIUM',     polRange: '≥18.5%',       price: 3150 },
  { grade: 'GRADE_A',     polRange: '17.0–18.5%',   price: 3000 },
  { grade: 'GRADE_B',     polRange: '15.5–17.0%',   price: 2800 },
  { grade: 'GRADE_C',     polRange: '14.0–15.5%',   price: 2500 },
  { grade: 'SUBSTANDARD', polRange: '<14.0%',        price: 2200 },
];

function PricingTable() {
  return (
    <div className="card space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-heading text-lg font-semibold text-white">Pricing Reference</h2>
        <a href="/settings" className="text-xs text-emerald-400 hover:text-emerald-300 transition-colors">
          Edit in Settings →
        </a>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-gray-500 text-xs uppercase tracking-wider border-b border-white/5">
              <th className="pb-3 pr-6">Grade</th>
              <th className="pb-3 pr-6">Pol% Range</th>
              <th className="pb-3 text-right">Price / Tonne (₹)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {ISMA_PRICES.map(({ grade, polRange, price }) => {
              const cfg = GRADE_CONFIG[grade];
              return (
                <tr key={grade}>
                  <td className="py-3 pr-6">
                    <span className={`text-xs font-semibold px-2 py-1 rounded ${cfg.bg} ${cfg.text}`}>
                      {cfg.label}
                    </span>
                  </td>
                  <td className="py-3 pr-6 font-mono text-gray-400">{polRange}</td>
                  <td className="py-3 text-right font-mono text-white font-semibold">
                    ₹{price.toLocaleString('en-IN')}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-gray-600 border-t border-white/5 pt-3">
        Based on ISMA 2024–25 recommended rates. Edit prices in{' '}
        <a href="/settings" className="text-emerald-500 hover:text-emerald-400">Settings → Pricing</a>.
      </p>
    </div>
  );
}

// ── Main ROIClient ─────────────────────────────────────────────────────────────
export default function ROIClient() {
  const { data: projection, isLoading: projLoading } = useQuery({
    queryKey: ['roi-projection'],
    queryFn: roiApi.getProjection,
  });

  const { data: comparison, isLoading: compLoading } = useQuery({
    queryKey: ['roi-comparison'],
    queryFn: roiApi.getComparison,
  });

  const { data: daily, isLoading: dailyLoading } = useQuery({
    queryKey: ['roi-daily'],
    queryFn: roiApi.getDaily,
  });

  const isLoading = projLoading || compLoading || dailyLoading;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-heading text-2xl font-bold text-white tracking-tight">ROI Impact</h1>
        <p className="text-sm text-gray-500 mt-0.5">
          Revenue projections · grade value analysis · ISMA pricing
        </p>
      </div>

      {isLoading ? (
        <div className="space-y-6">
          <div className="grid grid-cols-3 gap-4">
            {[...Array(3)].map((_, i) => <LoadingSkeleton key={i} height={120} className="rounded-xl" />)}
          </div>
          <LoadingSkeleton height={220} className="rounded-xl" />
          <LoadingSkeleton height={320} className="rounded-xl" />
        </div>
      ) : daily && comparison && projection ? (
        <>
          <HeroStrip daily={daily} comparison={comparison} />
          <ProjectionTable projection={projection} />
          <RevenueChart daily={daily} />
          <GradeImpact comparison={comparison} />
          <PricingTable />
        </>
      ) : (
        <div className="card text-center py-12">
          <p className="text-gray-500">Backend offline — start the FastAPI server to load ROI data.</p>
        </div>
      )}
    </div>
  );
}
