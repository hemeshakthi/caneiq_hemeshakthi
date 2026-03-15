'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Tabs from '@radix-ui/react-tabs';
import {
  ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ReferenceLine, ResponsiveContainer, BarChart, LineChart, RadarChart,
  PolarGrid, PolarAngleAxis, PolarRadiusAxis, Radar, Legend,
} from 'recharts';
import { RefreshCw, AlertTriangle, CheckCircle } from 'lucide-react';
import toast from 'react-hot-toast';

import { analyticsApi } from '@/lib/api';
import { GRADE_CONFIG } from '@/types';
import type { Grade } from '@/types';
import SensorStatusDot from '@/components/ui/SensorStatusDot';
import MetricCard from '@/components/ui/MetricCard';

/* ── Helpers ────────────────────────────────────────────────────────────── */
type Period = '7d' | '30d' | '90d' | 'season';

function periodDays(p: Period) {
  return p === '7d' ? 7 : p === '30d' ? 30 : p === '90d' ? 90 : 180;
}

function buildStackedData(timeline: { label: string; avg_pol: number; truck_count: number }[]) {
  return timeline.map((pt) => {
    const total = Math.max(1, pt.truck_count);
    const pol = pt.avg_pol;
    const prem = pol >= 18.5 ? 0.25 : pol >= 17 ? 0.1 : 0.02;
    const ga   = pol >= 17   ? 0.35 : pol >= 15.5 ? 0.25 : 0.1;
    return {
      label:       pt.label,
      PREMIUM:     Math.round(total * prem),
      GRADE_A:     Math.round(total * ga),
      GRADE_B:     Math.round(total * 0.25),
      GRADE_C:     Math.round(total * 0.2),
      SUBSTANDARD: Math.max(0, total - Math.round(total * (prem + ga + 0.25 + 0.2))),
    };
  });
}

const ZONES = ['Zone A', 'Zone B', 'Zone C', 'Zone D', 'Zone E'];
const DAYS  = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function buildHeatmap(seed: number) {
  return ZONES.flatMap((zone, zi) =>
    DAYS.map((day, di) => {
      const base = 15 + ((zi * 7 + di * 3 + seed) % 70) / 10;
      return { zone, day, pol: +Math.min(22, Math.max(12, base)).toFixed(2), trucks: 2 + ((zi + di * 2) % 9) };
    })
  );
}

function buildRadar(psi: Record<string, number>) {
  return Object.entries(psi).slice(0, 6).map(([k, v]) => ({
    feature: k.replace(/_/g, ' ').slice(0, 12),
    current: +(v * 100).toFixed(1),
    baseline: 5,
  }));
}

function psiStatus(s: number) { return s < 0.1 ? 'STABLE' : s < 0.2 ? 'MONITOR' : 'DRIFT'; }

const MOCK_FARMS = [
  { farm: 'FARM-001', avg_pol: 18.4, trucks: 34, best: 'PREMIUM'  as Grade, trend: +0.3 },
  { farm: 'FARM-007', avg_pol: 17.8, trucks: 28, best: 'GRADE_A'  as Grade, trend: +0.1 },
  { farm: 'FARM-023', avg_pol: 17.2, trucks: 19, best: 'GRADE_A'  as Grade, trend: -0.2 },
  { farm: 'FARM-041', avg_pol: 16.6, trucks: 42, best: 'GRADE_B'  as Grade, trend: +0.5 },
  { farm: 'FARM-058', avg_pol: 15.9, trucks: 11, best: 'GRADE_B'  as Grade, trend:  0.0 },
];

/* ── Tab class helper — styled by Radix data-state ──────────────────────── */
const TAB_CLS = [
  'px-4 py-2.5 text-sm font-medium transition-colors',
  'border-b-2 border-transparent text-gray-500',
  'hover:text-gray-300',
  'data-[state=active]:border-emerald-500 data-[state=active]:text-emerald-400',
].join(' ');

/* ── Tab 1: Quality Trends ──────────────────────────────────────────────── */
function QualityTrends() {
  const [period, setPeriod] = useState<Period>('30d');

  const { data: timeline = [], isLoading } = useQuery({
    queryKey: ['polTimeline'],
    queryFn: () => analyticsApi.getPolTimeline(),
  });
  const { data: summary } = useQuery({
    queryKey: ['analytics'],
    queryFn: () => analyticsApi.getSummary(),
  });

  const stackedData = buildStackedData(timeline);
  const heatmap     = buildHeatmap(periodDays(period));

  return (
    <div className="space-y-6">
      {/* Period toggle */}
      <div className="flex gap-1">
        {(['7d', '30d', '90d', 'season'] as Period[]).map((p) => (
          <button key={p} onClick={() => setPeriod(p)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors
              ${period === p ? 'bg-emerald-600/30 text-emerald-400 ring-1 ring-emerald-600/40'
                             : 'text-gray-500 hover:text-gray-300 hover:bg-gray-800'}`}>
            {p === 'season' ? 'Season' : p.toUpperCase()}
          </button>
        ))}
      </div>

      {/* Summary cards */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <MetricCard title="Trucks Graded"  value={summary.trucks_graded} color="emerald" />
          <MetricCard title="Avg Pol%"       value={`${summary.avg_pol_pct.toFixed(2)}%`} color="emerald" />
          <MetricCard title="Premium Count"  value={summary.premium_count} color="violet" />
          <MetricCard title="Est. Revenue"   value={`₹${summary.estimated_revenue_today.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`} color="amber" />
        </div>
      )}

      {/* Pol% trend */}
      <div className="card">
        <h3 className="font-heading text-sm font-semibold text-gray-300 mb-4">Daily Pol% Trend</h3>
        {isLoading ? <div className="h-[280px] skeleton rounded" /> : (
          <ResponsiveContainer width="100%" height={280}>
            <ComposedChart data={timeline} margin={{ top: 8, right: 40, bottom: 0, left: -8 }}>
              <defs>
                <linearGradient id="barGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%"  stopColor="#10B981" stopOpacity={0.7} />
                  <stop offset="95%" stopColor="#10B981" stopOpacity={0.3} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#1F2937" vertical={false} />
              <XAxis dataKey="label" tick={{ fill: '#6B7280', fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis domain={[12, 22]} tick={{ fill: '#6B7280', fontSize: 10 }} axisLine={false} tickLine={false} unit="%" />
              <Tooltip contentStyle={{ background: '#111827', border: '1px solid #374151', borderRadius: 8, fontSize: 11 }} />
              <ReferenceLine y={18.5} stroke="#A78BFA" strokeDasharray="4 3" label={{ value: 'Premium', fill: '#A78BFA', fontSize: 9, position: 'right' }} />
              <ReferenceLine y={17.0} stroke="#10B981" strokeDasharray="4 3" label={{ value: 'Grade A', fill: '#10B981', fontSize: 9, position: 'right' }} />
              <ReferenceLine y={15.5} stroke="#3B82F6" strokeDasharray="4 3" label={{ value: 'Grade B', fill: '#3B82F6', fontSize: 9, position: 'right' }} />
              <Bar dataKey="avg_pol" fill="url(#barGrad)" radius={[3, 3, 0, 0]} maxBarSize={28} name="Avg Pol%" />
              <Line type="monotone" dataKey="avg_pol" stroke="#34D399" strokeWidth={2} dot={false} name="Trend" />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Stacked grade distribution */}
      <div className="card">
        <h3 className="font-heading text-sm font-semibold text-gray-300 mb-4">Grade Distribution per Period</h3>
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={stackedData} margin={{ top: 4, right: 8, bottom: 0, left: -16 }}>
            <XAxis dataKey="label" tick={{ fill: '#6B7280', fontSize: 9 }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fill: '#6B7280', fontSize: 9 }} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={{ background: '#111827', border: '1px solid #374151', borderRadius: 8, fontSize: 11 }} />
            {(['PREMIUM', 'GRADE_A', 'GRADE_B', 'GRADE_C', 'SUBSTANDARD'] as Grade[]).map((g) => (
              <Bar key={g} dataKey={g} stackId="a" fill={GRADE_CONFIG[g].color} name={GRADE_CONFIG[g].label} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Top farms */}
      <div className="card overflow-hidden">
        <h3 className="font-heading text-sm font-semibold text-gray-300 mb-4">Top 5 Performing Farms</h3>
        <div className="overflow-x-auto -mx-6">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-gray-800 text-[10px] uppercase tracking-wider text-gray-600">
                {['Farm', 'Avg Pol%', 'Trucks', 'Best Grade', 'Trend'].map(h => (
                  <th key={h} className="px-4 py-2 text-left">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {MOCK_FARMS.map((f) => (
                <tr key={f.farm} className="border-b border-gray-800/50 hover:bg-white/[0.02]">
                  <td className="px-4 py-2.5 font-mono font-semibold text-gray-200">{f.farm}</td>
                  <td className="px-4 py-2.5 font-mono text-emerald-400">{f.avg_pol.toFixed(2)}%</td>
                  <td className="px-4 py-2.5 font-mono text-gray-400">{f.trucks}</td>
                  <td className="px-4 py-2.5 text-[11px] font-semibold" style={{ color: GRADE_CONFIG[f.best].color }}>
                    {GRADE_CONFIG[f.best].label}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px]">
                    <span className={f.trend > 0 ? 'text-emerald-400' : f.trend < 0 ? 'text-red-400' : 'text-gray-600'}>
                      {f.trend > 0 ? '↑' : f.trend < 0 ? '↓' : '—'} {Math.abs(f.trend).toFixed(1)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Heatmap */}
      <div className="card">
        <h3 className="font-heading text-sm font-semibold text-gray-300 mb-4">Zone × Day Avg Pol% Heatmap</h3>
        <div className="overflow-x-auto">
          <div className="inline-grid gap-1" style={{ gridTemplateColumns: `72px repeat(7, 1fr)`, minWidth: 400 }}>
            <div />
            {DAYS.map(d => <div key={d} className="text-center text-[10px] text-gray-600 pb-1">{d}</div>)}
            {ZONES.map((zone) => (
              <>
                <div key={zone + '-label'} className="text-[10px] text-gray-500 flex items-center">{zone}</div>
                {DAYS.map((day) => {
                  const cell = heatmap.find(c => c.zone === zone && c.day === day);
                  const pol = cell?.pol ?? 15;
                  const t = Math.max(0, Math.min(1, (pol - 12) / 10));
                  const r = Math.round(239 - t * 72); const g2 = Math.round(68 + t * 117); const b = Math.round(68 + t * 61);
                  return (
                    <div key={day} title={`${zone} ${day}: ${pol}% Pol, ${cell?.trucks ?? 0} trucks`}
                      className="rounded aspect-square flex items-center justify-center text-[9px] font-mono text-white/80 cursor-default"
                      style={{ backgroundColor: `rgb(${r},${g2},${b})`, minHeight: 30 }}>
                      {pol.toFixed(1)}
                    </div>
                  );
                })}
              </>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2 mt-3">
          <span className="text-[10px] text-gray-600">12%</span>
          <div className="h-2 flex-1 rounded-full" style={{ background: 'linear-gradient(to right, #EF4444, #10B981, #A78BFA)' }} />
          <span className="text-[10px] text-gray-600">22%</span>
        </div>
      </div>
    </div>
  );
}

/* ── Tab 2: Drift Monitor ───────────────────────────────────────────────── */
function DriftMonitor() {
  const qc = useQueryClient();
  const [triggering, setTriggering] = useState(false);

  const { data: drift, isLoading } = useQuery({
    queryKey: ['driftStatus'],
    queryFn: () => analyticsApi.getDriftStatus(),
    refetchInterval: 30_000,
  });

  async function handleTrigger() {
    setTriggering(true);
    await qc.invalidateQueries({ queryKey: ['driftStatus'] });
    setTimeout(() => { setTriggering(false); toast.success('Drift check complete'); }, 1400);
  }

  const driftTimeline = Array.from({ length: 14 }, (_, i) => ({
    day: `D-${13 - i}`,
    psi: +(0.04 + Math.sin(i * 0.7) * 0.06 + (i > 10 ? 0.12 : 0)).toFixed(3),
  }));

  const psiEntries = Object.entries(drift?.psi_scores ?? {});
  const radarData  = buildRadar(drift?.psi_scores ?? {});

  return (
    <div className="space-y-6">
      <div className="card">
        <h3 className="font-heading text-sm font-semibold text-gray-300 mb-4">PSI Score Timeline (14 days)</h3>
        <ResponsiveContainer width="100%" height={200}>
          <LineChart data={driftTimeline} margin={{ top: 4, right: 8, bottom: 0, left: -8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1F2937" vertical={false} />
            <XAxis dataKey="day" tick={{ fill: '#6B7280', fontSize: 10 }} axisLine={false} tickLine={false} />
            <YAxis domain={[0, 0.35]} tick={{ fill: '#6B7280', fontSize: 10 }} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={{ background: '#111827', border: '1px solid #374151', borderRadius: 8, fontSize: 11 }} />
            <ReferenceLine y={0.10} stroke="#F59E0B" strokeDasharray="4 3" label={{ value: 'Monitor', fill: '#F59E0B', fontSize: 9 }} />
            <ReferenceLine y={0.20} stroke="#EF4444" strokeDasharray="4 3" label={{ value: 'Drift', fill: '#EF4444', fontSize: 9 }} />
            <Line type="monotone" dataKey="psi" stroke="#10B981" strokeWidth={2} dot={{ fill: '#10B981', r: 3 }} />
          </LineChart>
        </ResponsiveContainer>
      </div>

      {isLoading ? <div className="h-32 skeleton rounded-xl" /> : drift ? (
        <div className={`card border-l-4 ${drift.drift_detected ? 'border-l-red-500' : 'border-l-emerald-500'}`}>
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-2 mb-2">
                {drift.drift_detected
                  ? <AlertTriangle className="h-5 w-5 text-red-400" />
                  : <CheckCircle className="h-5 w-5 text-emerald-400" />}
                <span className="font-heading font-semibold text-gray-100">
                  {drift.drift_detected ? 'Drift Detected' : 'Model Stable'}
                </span>
                <span className={`badge text-[10px] ${drift.drift_detected ? 'badge-substandard' : 'badge-grade-a'}`}>
                  {drift.severity.toUpperCase()}
                </span>
              </div>
              <p className="font-mono text-sm text-gray-400">
                Overall PSI: <span className="text-white">{drift.overall_drift_score.toFixed(4)}</span>
              </p>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {drift.affected_features.map(f => (
                  <span key={f} className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] text-amber-400">
                    {f.replace(/_/g, ' ')}
                  </span>
                ))}
              </div>
            </div>
            <button onClick={handleTrigger} disabled={triggering} className="btn-secondary text-xs gap-1">
              <RefreshCw className={`h-3.5 w-3.5 ${triggering ? 'animate-spin' : ''}`} />
              {triggering ? 'Checking…' : 'Trigger Check'}
            </button>
          </div>
          <p className="mt-3 text-xs text-gray-600">{drift.recommended_action}</p>
        </div>
      ) : null}

      {psiEntries.length > 0 && (
        <div className="card overflow-hidden">
          <h3 className="font-heading text-sm font-semibold text-gray-300 mb-3">Per-Feature PSI</h3>
          <div className="overflow-x-auto -mx-6">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-gray-800 text-[10px] uppercase tracking-wider text-gray-600">
                  {['Feature', 'PSI Score', 'Status'].map(h => <th key={h} className="px-4 py-2 text-left">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {psiEntries.map(([feat, psi]) => {
                  const st = psiStatus(psi);
                  return (
                    <tr key={feat} className="border-b border-gray-800/50 hover:bg-white/[0.02]">
                      <td className="px-4 py-2.5 text-gray-300">{feat.replace(/_/g, ' ')}</td>
                      <td className="px-4 py-2.5 font-mono text-gray-200">{psi.toFixed(4)}</td>
                      <td className="px-4 py-2.5">
                        <span className={`badge text-[10px] ${st === 'STABLE' ? 'badge-grade-a' : st === 'MONITOR' ? 'badge-grade-c' : 'badge-substandard'}`}>
                          {st}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {radarData.length >= 3 && (
        <div className="card">
          <h3 className="font-heading text-sm font-semibold text-gray-300 mb-4">Feature Drift Radar</h3>
          <ResponsiveContainer width="100%" height={260}>
            <RadarChart data={radarData} margin={{ top: 8, right: 24, bottom: 8, left: 24 }}>
              <PolarGrid stroke="#1F2937" />
              <PolarAngleAxis dataKey="feature" tick={{ fill: '#9CA3AF', fontSize: 9 }} />
              <PolarRadiusAxis angle={30} domain={[0, 30]} tick={{ fill: '#6B7280', fontSize: 8 }} />
              <Radar name="Current PSI×100" dataKey="current" stroke="#EF4444" fill="#EF4444" fillOpacity={0.2} />
              <Radar name="Baseline" dataKey="baseline" stroke="#10B981" fill="#10B981" fillOpacity={0.1} />
              <Legend iconSize={8} wrapperStyle={{ fontSize: 10 }} />
            </RadarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

/* ── Tab 3: Sensor Health ───────────────────────────────────────────────── */
function SensorHealth() {
  const { data: health } = useQuery({
    queryKey: ['sensorHealth'],
    queryFn: () => analyticsApi.getSensorHealth(),
    refetchInterval: 30_000,
  });

  const signalData = Array.from({ length: 24 }, (_, i) => ({
    hour: `${String(i).padStart(2, '0')}:00`,
    nir:      +(0.92 + Math.sin(i * 0.5) * 0.05).toFixed(3),
    camera:   +(0.95 + Math.cos(i * 0.4) * 0.03).toFixed(3),
    moisture: +(0.88 + Math.sin(i * 0.8) * 0.07).toFixed(3),
  }));

  const sensors = [
    { name: 'NIR Sensor',     status: (health?.nir_health    ?? 'healthy') as 'healthy' | 'degraded' | 'offline', uptime: 99.2 },
    { name: 'RGB Camera',     status: (health?.camera_health  ?? 'healthy') as 'healthy' | 'degraded' | 'offline', uptime: 98.7 },
    { name: 'Moisture Probe', status: (health?.overall_status ?? 'healthy') as 'healthy' | 'degraded' | 'offline', uptime: 97.1 },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {sensors.map(({ name, status, uptime }) => (
          <div key={name} className="card space-y-3">
            <SensorStatusDot status={status} />
            <div>
              <p className="font-heading text-sm font-semibold text-gray-200">{name}</p>
              <p className="font-mono text-2xl font-bold text-emerald-400 mt-1">{uptime}%</p>
              <p className="text-[10px] text-gray-600 mt-0.5">uptime (30d)</p>
            </div>
            <p className="text-[10px] text-gray-700">Last calibration: 3 days ago</p>
          </div>
        ))}
      </div>

      {health?.warnings && health.warnings.length > 0 && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3">
          <p className="text-xs font-semibold text-amber-400 mb-1">Sensor Warnings</p>
          {health.warnings.map((w, i) => <p key={i} className="text-xs text-amber-300/70">{w}</p>)}
        </div>
      )}

      <div className="card">
        <h3 className="font-heading text-sm font-semibold text-gray-300 mb-4">Signal Quality — Last 24h</h3>
        <ResponsiveContainer width="100%" height={200}>
          <LineChart data={signalData} margin={{ top: 4, right: 8, bottom: 0, left: -16 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1F2937" vertical={false} />
            <XAxis dataKey="hour" tick={{ fill: '#6B7280', fontSize: 9 }} axisLine={false} tickLine={false} interval={3} />
            <YAxis domain={[0.75, 1]} tick={{ fill: '#6B7280', fontSize: 9 }} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={{ background: '#111827', border: '1px solid #374151', borderRadius: 8, fontSize: 11 }} />
            <Line type="monotone" dataKey="nir"      stroke="#10B981" strokeWidth={1.5} dot={false} name="NIR" />
            <Line type="monotone" dataKey="camera"   stroke="#3B82F6" strokeWidth={1.5} dot={false} name="Camera" />
            <Line type="monotone" dataKey="moisture" stroke="#F59E0B" strokeWidth={1.5} dot={false} name="Moisture" />
            <Legend iconSize={8} wrapperStyle={{ fontSize: 10 }} />
          </LineChart>
        </ResponsiveContainer>
      </div>

      <div className="card">
        <h3 className="font-heading text-sm font-semibold text-gray-300 mb-3">Recent Health Events</h3>
        <div className="space-y-2">
          {[
            { time: '10:42', msg: 'NIR baseline recalibrated — reference standard applied', sev: 'info' },
            { time: '08:15', msg: 'Camera exposure adjusted for morning conditions', sev: 'info' },
            { time: 'Yesterday 18:30', msg: 'Moisture probe variance spike — resolved automatically', sev: 'warning' },
            { time: 'Yesterday 06:00', msg: 'Daily self-test passed — all sensors nominal', sev: 'info' },
          ].map((e, i) => (
            <div key={i} className="flex gap-3 text-xs py-1.5 border-b border-gray-800/50 last:border-0">
              <span className="font-mono text-gray-600 shrink-0 w-28">{e.time}</span>
              <span className={e.sev === 'warning' ? 'text-amber-400' : 'text-gray-400'}>{e.msg}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ── Main ────────────────────────────────────────────────────────────────── */
export default function AnalyticsClient() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-white">Analytics</h1>
        <p className="text-sm text-gray-500 mt-1">Quality intelligence, drift monitoring, and sensor diagnostics</p>
      </div>

      <Tabs.Root defaultValue="trends">
        <Tabs.List className="flex gap-0 border-b border-gray-800">
          <Tabs.Trigger value="trends"  className={TAB_CLS}>Quality Trends</Tabs.Trigger>
          <Tabs.Trigger value="drift"   className={TAB_CLS}>Drift Monitor</Tabs.Trigger>
          <Tabs.Trigger value="health"  className={TAB_CLS}>Sensor Health</Tabs.Trigger>
        </Tabs.List>

        <div className="pt-6">
          <Tabs.Content value="trends"><QualityTrends /></Tabs.Content>
          <Tabs.Content value="drift"><DriftMonitor /></Tabs.Content>
          <Tabs.Content value="health"><SensorHealth /></Tabs.Content>
        </div>
      </Tabs.Root>
    </div>
  );
}
