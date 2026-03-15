'use client';

import { useState, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Cell,
  ResponsiveContainer, ReferenceLine,
} from 'recharts';
import { Camera, Cpu, Layers, Sparkles, Waves, CheckCircle, ChevronDown, Flag, Save } from 'lucide-react';
import toast from 'react-hot-toast';

import { gradingApi } from '@/lib/api';
import { GRADE_CONFIG } from '@/types';
import type { GradingResult, Grade } from '@/types';
import NIRSpectrumChart from '@/components/ui/NIRSpectrumChart';
import GradeBadge from '@/components/ui/GradeBadge';

/* ── Helpers ─────────────────────────────────────────────────────────────────── */
function generateNIR(pol: number, seed: number): number[] {
  return Array.from({ length: 64 }, (_, i) => {
    const wl = 1100 + i * 15;
    const base   = 0.28 + 0.15 * Math.sin(i * 0.28 + seed);
    const suc    = (pol / 22) * 0.18 * Math.exp(-((i - 38) ** 2) / 55);
    const moist  = 0.10 * Math.exp(-((i - 23) ** 2) / 32);
    return Math.max(0, base + suc + moist + (Math.sin(i * 17.3 + seed) * 0.012));
  });
}

function displayName(name: string) {
  return name.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase()).slice(0, 28);
}

/* ── 5-step animation ────────────────────────────────────────────────────────── */
const STEPS = [
  { icon: Camera,   text: 'Capturing RGB image...' },
  { icon: Waves,    text: 'Reading NIR spectrum (64 bands)...' },
  { icon: Cpu,      text: 'Extracting features...' },
  { icon: Layers,   text: 'Running 3-model ensemble...' },
  { icon: Sparkles, text: 'Computing SHAP attribution...' },
];

/* ── Confidence ring ─────────────────────────────────────────────────────────── */
function ConfidenceRing({ confidence }: { confidence: number }) {
  const r = 44, circ = 2 * Math.PI * r;
  const pct = Math.round(confidence * 100);
  const dash = (confidence * circ).toFixed(1);
  const color = pct >= 80 ? '#10B981' : pct >= 60 ? '#F59E0B' : '#EF4444';

  return (
    <svg width={120} height={120} className="shrink-0">
      <circle cx={60} cy={60} r={r} fill="none" stroke="#1F2937" strokeWidth={8} />
      <motion.circle
        cx={60} cy={60} r={r}
        fill="none"
        stroke={color}
        strokeWidth={8}
        strokeLinecap="round"
        strokeDasharray={`${dash} ${circ}`}
        transform="rotate(-90 60 60)"
        initial={{ strokeDasharray: `0 ${circ}` }}
        animate={{ strokeDasharray: `${dash} ${circ}` }}
        transition={{ duration: 1, ease: 'easeOut' }}
      />
      <text x={60} y={55} textAnchor="middle" fill="#9CA3AF" fontSize={10}>Conf.</text>
      <text x={60} y={73} textAnchor="middle" fill="white" fontSize={18} fontFamily="monospace" fontWeight="bold">
        {pct}%
      </text>
    </svg>
  );
}

/* ── Override dropdown ───────────────────────────────────────────────────────── */
function OverrideDropdown({ current }: { current: Grade }) {
  const [open, setOpen] = useState(false);
  const grades: Grade[] = ['PREMIUM', 'GRADE_A', 'GRADE_B', 'GRADE_C', 'SUBSTANDARD'];
  return (
    <div className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="btn-secondary gap-1 text-xs px-3 py-1.5"
      >
        Override Grade <ChevronDown className="h-3.5 w-3.5" />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}
            className="absolute left-0 top-full mt-1 z-10 w-44 rounded-xl border border-gray-700 bg-gray-900 shadow-xl py-1"
          >
            {grades.map((g) => (
              <button
                key={g}
                onClick={() => { toast.success(`Grade overridden to ${GRADE_CONFIG[g].label}`); setOpen(false); }}
                className={`flex w-full items-center gap-2 px-3 py-2 text-xs hover:bg-gray-800 transition-colors
                  ${g === current ? 'text-emerald-400' : 'text-gray-300'}`}
              >
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: GRADE_CONFIG[g].color }} />
                {GRADE_CONFIG[g].label}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ── Main component ──────────────────────────────────────────────────────────── */
export default function GradingClient() {
  const [phase, setPhase]         = useState<'idle' | 'loading' | 'done'>('idle');
  const [doneSteps, setDoneSteps] = useState<boolean[]>([false, false, false, false, false]);
  const [result, setResult]       = useState<GradingResult | null>(null);
  const [nir, setNir]             = useState<number[]>([]);
  const pendingRef                = useRef<GradingResult | null>(null);
  const stepRef                   = useRef(0);
  const qc                        = useQueryClient();

  const { data: sessions } = useQuery({
    queryKey: ['recent-grading'],
    queryFn: () => gradingApi.listSessions(1, 10),
    refetchInterval: 15_000,
  });

  /* Advance steps one by one, then commit result when all done */
  useEffect(() => {
    if (phase !== 'loading') return;
    setDoneSteps([false, false, false, false, false]);
    stepRef.current = 0;

    const timers: ReturnType<typeof setTimeout>[] = [];
    STEPS.forEach((_, i) => {
      timers.push(
        setTimeout(() => {
          setDoneSteps((prev) => prev.map((v, idx) => idx <= i ? true : v));
          if (i === STEPS.length - 1) {
            // All steps done — if API already returned, show result
            setTimeout(() => {
              if (pendingRef.current) {
                setResult(pendingRef.current);
                setNir(generateNIR(pendingRef.current.pol_pct, pendingRef.current.session_id.charCodeAt(0)));
                setPhase('done');
                qc.invalidateQueries({ queryKey: ['recent-grading'] });
              }
            }, 300);
          }
        }, (i + 1) * 450)
      );
    });
    return () => timers.forEach(clearTimeout);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  async function handleStart() {
    setPhase('loading');
    pendingRef.current = null;
    try {
      const data = await gradingApi.simulate();
      pendingRef.current = data;
      // If animation already finished, show immediately
      if (doneSteps[4]) {
        setResult(data);
        setNir(generateNIR(data.pol_pct, data.session_id.charCodeAt(0)));
        setPhase('done');
        qc.invalidateQueries({ queryKey: ['recent-grading'] });
      }
    } catch (err) {
      toast.error((err as Error).message ?? 'Grading failed');
      setPhase('idle');
    }
  }

  const polColor = result ? GRADE_CONFIG[result.grade]?.color ?? '#10B981' : '#10B981';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-white">Sugarcane Grading</h1>
        <p className="text-sm text-gray-500 mt-1">Simulate a truck arrival and get instant AI-powered Pol% grade</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[45fr_55fr] gap-6">

        {/* ─── LEFT: Input panel ───────────────────────────────────────────────── */}
        <div className="space-y-4">
          <div className="card">
            <h2 className="font-heading text-base font-semibold text-white mb-4">Simulate Truck Arrival</h2>

            {/* START GRADING button */}
            {phase === 'idle' && (
              <button onClick={handleStart} className="btn-primary w-full justify-center py-4 text-base font-bold tracking-wide">
                START GRADING
              </button>
            )}

            {/* 5-step progress animation */}
            {phase === 'loading' && (
              <div className="space-y-3">
                {/* Progress bar */}
                <div className="h-1.5 rounded-full bg-gray-800 overflow-hidden mb-4">
                  <motion.div
                    className="h-1.5 rounded-full bg-emerald-500"
                    initial={{ width: 0 }}
                    animate={{ width: `${(doneSteps.filter(Boolean).length / STEPS.length) * 100}%` }}
                    transition={{ duration: 0.4 }}
                  />
                </div>

                {STEPS.map((step, i) => {
                  const Icon = step.icon;
                  const done = doneSteps[i];
                  const active = !done && (i === 0 || doneSteps[i - 1]);
                  return (
                    <motion.div
                      key={i}
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: active || done ? 1 : 0.3, x: 0 }}
                      className="flex items-center gap-3"
                    >
                      {done ? (
                        <CheckCircle className="h-5 w-5 text-emerald-400 shrink-0" />
                      ) : (
                        <div className={`flex h-5 w-5 items-center justify-center shrink-0 rounded-full
                          ${active ? 'bg-emerald-500/20' : 'bg-gray-800'}`}>
                          <Icon className={`h-3 w-3 ${active ? 'text-emerald-400' : 'text-gray-600'}`} />
                        </div>
                      )}
                      <span className={`text-sm ${done ? 'text-emerald-400' : active ? 'text-gray-300' : 'text-gray-600'}`}>
                        {step.text}
                      </span>
                      {active && (
                        <span className="ml-auto flex gap-0.5">
                          {[0, 1, 2].map((j) => (
                            <motion.span key={j} className="h-1 w-1 rounded-full bg-emerald-500"
                              animate={{ opacity: [0.3, 1, 0.3] }}
                              transition={{ duration: 0.8, delay: j * 0.15, repeat: Infinity }} />
                          ))}
                        </span>
                      )}
                    </motion.div>
                  );
                })}
              </div>
            )}

            {/* Reset button after completion */}
            {phase === 'done' && (
              <button
                onClick={() => { setPhase('idle'); setResult(null); }}
                className="btn-secondary w-full justify-center py-2"
              >
                Grade Another Truck
              </button>
            )}
          </div>

          {/* Sensor readings card — shown after completion */}
          <AnimatePresence>
            {phase === 'done' && result && (
              <motion.div
                initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
                className="card space-y-4"
              >
                <h3 className="font-heading text-sm font-semibold text-gray-300">Sensor Readings</h3>

                {/* NIR spectrum */}
                {nir.length > 0 && (
                  <div>
                    <p className="text-[10px] text-gray-600 mb-1.5 font-mono uppercase tracking-wider">
                      NIR Spectrum — 64 bands
                    </p>
                    <NIRSpectrumChart spectrum={nir} height={90} />
                  </div>
                )}

                {/* Readings grid */}
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <p className="text-[10px] text-gray-600 uppercase tracking-wider">Moisture Proxy</p>
                    <p className={`font-mono font-bold mt-0.5
                      ${(result.moisture_proxy ?? 0) > 82 ? 'text-red-400' :
                        (result.moisture_proxy ?? 0) > 75 ? 'text-amber-400' : 'text-emerald-400'}`}>
                      {result.moisture_proxy ? `${result.moisture_proxy.toFixed(1)}%` : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-gray-600 uppercase tracking-wider">Truck Weight</p>
                    <p className="font-mono font-bold text-gray-200 mt-0.5">
                      {result.truck_weight_tonnes ? `${result.truck_weight_tonnes}T` : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-gray-600 uppercase tracking-wider">Variety</p>
                    <span className="inline-block mt-0.5 rounded-full bg-blue-500/15 px-2 py-0.5 text-[11px] font-semibold text-blue-400">
                      {result.variety_code ?? '—'}
                    </span>
                  </div>
                  <div>
                    <p className="text-[10px] text-gray-600 uppercase tracking-wider">Field Zone</p>
                    <span className="inline-block mt-0.5 rounded-full bg-violet-500/15 px-2 py-0.5 text-[11px] font-semibold text-violet-400">
                      {result.field_zone ?? '—'}
                    </span>
                  </div>
                </div>

                <div className="text-[10px] font-mono text-gray-700 border-t border-gray-800 pt-3">
                  Sensor: {result.sensor_health_status} · Latency: {result.inference_latency_ms}ms
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* ─── RIGHT: Prediction result ─────────────────────────────────────────── */}
        <AnimatePresence>
          {phase === 'done' && result && (
            <motion.div
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              className="space-y-4"
            >
              {/* Hero */}
              <div className="card text-center py-6">
                <div className="font-mono text-6xl font-black tabular-nums mb-2" style={{ color: polColor }}>
                  {result.pol_pct.toFixed(2)}%
                </div>
                <div className="text-sm text-gray-500 mb-3">Pol content</div>
                <GradeBadge grade={result.grade} size="lg" />

                {/* Confidence ring + uncertainty bracket */}
                <div className="flex items-center justify-center gap-8 mt-5">
                  <ConfidenceRing confidence={result.confidence} />
                  <div className="flex-1 max-w-[200px]">
                    <p className="text-[10px] text-gray-600 mb-2">Uncertainty range (±0.18%)</p>
                    <div className="relative h-2 rounded-full bg-gray-700">
                      {(() => {
                        const lo = result.pol_pct - 0.18, hi = result.pol_pct + 0.18;
                        const min = 12, max = 22;
                        const lp = ((lo - min)/(max - min)*100).toFixed(1);
                        const hp = ((hi - min)/(max - min)*100).toFixed(1);
                        const vp = ((result.pol_pct - min)/(max - min)*100).toFixed(1);
                        return (
                          <>
                            <div className="absolute h-2 rounded-full bg-emerald-500/30"
                              style={{ left: `${lp}%`, width: `${parseFloat(hp)-parseFloat(lp)}%` }} />
                            <div className="absolute top-1/2 -translate-y-1/2 h-4 w-0.5 rounded-full bg-white"
                              style={{ left: `${vp}%` }} />
                          </>
                        );
                      })()}
                    </div>
                    <div className="flex justify-between text-[10px] font-mono text-gray-600 mt-1">
                      <span>{(result.pol_pct - 0.18).toFixed(2)}%</span>
                      <span>{(result.pol_pct + 0.18).toFixed(2)}%</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Model consensus */}
              <div className="card">
                <h3 className="font-heading text-sm font-semibold text-gray-300 mb-3">Model Consensus</h3>
                <div className="grid grid-cols-3 gap-3">
                  {[
                    { label: 'XGBoost', val: result.xgb_prediction,  key: 'xgboost', color: '#10B981' },
                    { label: 'Ridge',   val: result.ridge_prediction, key: 'ridge',   color: '#3B82F6' },
                    { label: 'Image',   val: result.image_prediction, key: 'image',   color: '#F59E0B' },
                  ].map(({ label, val, key, color }) => {
                    const w = result.modality_weights?.[key] ?? 0;
                    const diff = val != null ? val - result.pol_pct : null;
                    return (
                      <div key={label} className="rounded-lg bg-gray-800/60 p-3 text-center">
                        <div className="font-mono text-base font-bold tabular-nums" style={{ color }}>
                          {val != null ? val.toFixed(2) : '—'}
                        </div>
                        <div className="text-[10px] text-gray-600 mt-0.5">{label}</div>
                        <div className="text-[10px] font-mono mt-1" style={{ color }}>
                          {(w * 100).toFixed(0)}% weight
                        </div>
                        {diff != null && (
                          <div className={`text-[10px] font-mono mt-0.5 ${diff >= 0 ? 'text-emerald-500' : 'text-red-500'}`}>
                            {diff >= 0 ? '+' : ''}{diff.toFixed(2)}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* SHAP waterfall */}
              {result.shap_data.length > 0 && (
                <div className="card">
                  <h3 className="font-heading text-sm font-semibold text-gray-300 mb-3">SHAP Feature Contributions</h3>
                  <ResponsiveContainer width="100%" height={400}>
                    <BarChart
                      data={[...result.shap_data].sort((a, b) => Math.abs(b.shap_value) - Math.abs(a.shap_value)).slice(0, 12)}
                      layout="vertical"
                      margin={{ top: 0, right: 20, bottom: 0, left: 8 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#1F2937" horizontal={false} />
                      <XAxis type="number" tick={{ fill: '#6B7280', fontSize: 9 }} axisLine={false} tickLine={false} tickFormatter={(v) => v.toFixed(2)} />
                      <YAxis type="category" dataKey="feature_name" width={120} tick={{ fill: '#9CA3AF', fontSize: 9 }}
                        axisLine={false} tickLine={false} tickFormatter={displayName} />
                      <Tooltip
                        contentStyle={{ background: '#111827', border: '1px solid #374151', borderRadius: 8, fontSize: 11 }}
                        formatter={(v: number, _: string, p: any) => [
                          `${v >= 0 ? '+' : ''}${v.toFixed(4)}`,
                          displayName(p.payload.feature_name),
                        ]}
                      />
                      <ReferenceLine x={0} stroke="#374151" />
                      <Bar dataKey="shap_value" radius={[0, 3, 3, 0]} maxBarSize={22}>
                        {result.shap_data.slice(0, 12).map((e, i) => (
                          <Cell key={i} fill={e.shap_value >= 0 ? '#10B981' : '#EF4444'} opacity={0.85} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}

              {/* NL explanation */}
              {result.natural_language_explanation && (
                <div className="rounded-xl border-l-2 border-emerald-500 bg-gray-800/50 px-5 py-4">
                  <p className="text-sm italic text-gray-300 leading-relaxed">
                    "{result.natural_language_explanation}"
                  </p>
                  <p className="mt-2 text-[10px] text-emerald-700">AI-generated explanation</p>
                </div>
              )}

              {/* Action buttons */}
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => toast.success('Session logged successfully')}
                  className="btn-primary text-sm"
                >
                  <Save className="h-3.5 w-3.5" /> Confirm &amp; Log
                </button>
                <button
                  onClick={() => toast.success('Flagged for lab re-check', { icon: '🔬' })}
                  className="inline-flex items-center gap-2 rounded-lg border border-amber-600/40 bg-amber-500/10 px-4 py-2 text-sm font-medium text-amber-400 hover:bg-amber-500/20 transition-colors"
                >
                  <Flag className="h-3.5 w-3.5" /> Flag for Lab Re-check
                </button>
                <OverrideDropdown current={result.grade} />
              </div>

              {/* Last 10 sessions */}
              <div className="card overflow-hidden">
                <h3 className="font-heading text-sm font-semibold text-gray-300 mb-3">Last 10 Sessions</h3>
                <div className="overflow-x-auto -mx-6">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-gray-800 text-[10px] uppercase tracking-wider text-gray-600">
                        {['Truck', 'Pol%', 'Grade', 'Weight', 'Time'].map(h => (
                          <th key={h} className="px-4 py-2 text-left">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {(sessions?.sessions ?? []).map((s) => (
                        <tr key={s.id} className="border-b border-gray-800/50 hover:bg-white/[0.02]">
                          <td className="px-4 py-2 font-mono font-semibold text-gray-200">{s.truck_id}</td>
                          <td className="px-4 py-2 font-mono tabular-nums" style={{ color: GRADE_CONFIG[s.grade]?.color }}>
                            {(s.pol_pct ?? s.pol_percentage ?? 0).toFixed(2)}%
                          </td>
                          <td className="px-4 py-2"><GradeBadge grade={s.grade} size="sm" /></td>
                          <td className="px-4 py-2 font-mono text-gray-500">
                            {s.truck_weight_tonnes ? `${s.truck_weight_tonnes}T` : '—'}
                          </td>
                          <td className="px-4 py-2 font-mono text-gray-600 text-[10px]">
                            {new Date(s.created_at ?? s.timestamp).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                          </td>
                        </tr>
                      ))}
                      {(sessions?.sessions ?? []).length === 0 && (
                        <tr><td colSpan={5} className="px-4 py-6 text-center text-gray-600 italic">No sessions yet</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Idle/loading placeholder for right column */}
        {phase !== 'done' && (
          <div className="card flex flex-col items-center justify-center min-h-[300px] text-center">
            <div className="h-16 w-16 rounded-full bg-gray-800 flex items-center justify-center mb-4">
              <Sparkles className="h-8 w-8 text-gray-600" />
            </div>
            <p className="font-heading text-base text-gray-500">
              {phase === 'loading' ? 'Analysing sample…' : 'Start grading to see prediction'}
            </p>
            {phase === 'loading' && (
              <p className="text-xs text-gray-700 mt-1">3-model ensemble running</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
