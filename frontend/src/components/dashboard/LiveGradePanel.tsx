'use client';

import { useEffect } from 'react';
import { motion, useSpring } from 'framer-motion';
import { format } from 'date-fns';
import GradeBadge from '@/components/ui/GradeBadge';
import { GRADE_CONFIG } from '@/types';
import type { GradingResult } from '@/types';

type PolPrediction = GradingResult;

interface Props {
  prediction: PolPrediction | null;
}

/* ── SVG Gauge constants ────────────────────────────────────────────────────── */
const CX = 140, CY = 145, R = 110;

function polar(deg: number) {
  const rad = (deg * Math.PI) / 180;
  return [CX + R * Math.cos(rad), CY - R * Math.sin(rad)] as const;
}

function arc(a1: number, a2: number) {
  const [sx, sy] = polar(a1);
  const [ex, ey] = polar(a2);
  const large = Math.abs(a1 - a2) > 180 ? 1 : 0;
  return `M ${sx} ${sy} A ${R} ${R} 0 ${large} 0 ${ex} ${ey}`;
}

const ZONES = [
  { a1: 180, a2: 144, color: '#EF4444', label: '12-14%' }, // red
  { a1: 144, a2: 108, color: '#F59E0B', label: '14-16%' }, // amber
  { a1: 108, a2:  63, color: '#10B981', label: '16-18.5%' }, // emerald
  { a1:  63, a2:   0, color: '#A78BFA', label: '18.5-22%' }, // violet
];

function polToAngle(pol: number) {
  return 180 - ((Math.max(12, Math.min(22, pol)) - 12) / 10) * 180;
}

function zoneColor(pol: number) {
  if (pol >= 18.5) return '#A78BFA';
  if (pol >= 16)   return '#10B981';
  if (pol >= 14)   return '#F59E0B';
  return '#EF4444';
}

/* ── Gauge component ─────────────────────────────────────────────────────────── */
function Gauge({ pol }: { pol: number }) {
  const rotation = useSpring(-90, { stiffness: 70, damping: 18 });

  useEffect(() => {
    const targetAngle = polToAngle(pol);
    // Convert gauge angle (0=right, 180=left) to rotation relative to pointing up
    const rot = -90 + (180 - targetAngle);
    rotation.set(rot);
  }, [pol]);

  const color = zoneColor(pol);

  return (
    <svg viewBox="0 0 280 175" width="100%">
      {/* Track */}
      <path d={arc(180, 0)} fill="none" stroke="#1F2937" strokeWidth={18} strokeLinecap="butt" />

      {/* Colored zone arcs */}
      {ZONES.map((z) => (
        <path key={z.label} d={arc(z.a1, z.a2)} fill="none"
          stroke={z.color} strokeWidth={18} strokeLinecap="butt" opacity={0.85} />
      ))}

      {/* Needle group, rotates around center */}
      <g transform={`translate(${CX}, ${CY})`}>
        <motion.g style={{ rotate: rotation }}>
          {/* Needle line */}
          <line x1={0} y1={8} x2={0} y2={-94}
            stroke="white" strokeWidth={2.5} strokeLinecap="round" />
          {/* Tip diamond */}
          <polygon points="0,-98 3,-90 0,-82 -3,-90"
            fill="white" opacity={0.9} />
        </motion.g>
        {/* Hub */}
        <circle cx={0} cy={0} r={7} fill={color} stroke="#0A0E1A" strokeWidth={2} />
      </g>

      {/* Zone labels */}
      <text x={18}  y={155} fontSize={9} fill="#EF4444" textAnchor="start">12%</text>
      <text x={262} y={155} fontSize={9} fill="#A78BFA" textAnchor="end">22%</text>
    </svg>
  );
}

/* ── Main panel ──────────────────────────────────────────────────────────────── */
export default function LiveGradePanel({ prediction }: Props) {
  const pol  = prediction?.pol_pct ?? 0;
  const cfg  = prediction ? GRADE_CONFIG[prediction.grade] : null;
  const conf = prediction ? Math.round(prediction.confidence * 100) : 0;

  return (
    <div className="card flex flex-col gap-0">
      <h3 className="font-heading text-sm font-semibold text-gray-300 mb-4">Live Pol% Gauge</h3>

      <div className="flex flex-col lg:flex-row gap-6">

        {/* LEFT — Gauge */}
        <div className="flex flex-col items-center lg:w-[40%]">
          <Gauge pol={pol} />

          {/* Center readings below gauge */}
          <div className="mt-1 text-center space-y-1">
            <div
              className="font-mono text-4xl font-bold tabular-nums"
              style={{ color: zoneColor(pol) }}
            >
              {pol.toFixed(2)}%
            </div>

            {prediction ? (
              <>
                <GradeBadge grade={prediction.grade} size="md" />
                <div className="text-xs text-gray-500 space-y-0.5 mt-1">
                  <p>Truck: <span className="font-mono text-gray-300">{prediction.truck_id}</span></p>
                  <p>Confidence: <span className="font-mono text-gray-300">{conf}%</span></p>
                </div>
              </>
            ) : (
              <p className="text-xs text-gray-600">Awaiting truck…</p>
            )}
          </div>
        </div>

        {/* RIGHT — Last prediction details */}
        <div className="flex-1 space-y-4">
          <h4 className="font-heading text-sm font-semibold text-gray-200">Last Prediction</h4>

          {!prediction ? (
            <p className="text-sm text-gray-600 italic">No prediction yet — click "New Grading" or wait for stream.</p>
          ) : (
            <>
              {/* Metadata row */}
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                {[
                  ['Truck',    prediction.truck_id],
                  ['Weight',   prediction.truck_weight_tonnes ? `${prediction.truck_weight_tonnes}T` : '—'],
                  ['Variety',  prediction.variety_code ?? '—'],
                  ['Zone',     prediction.field_zone ?? '—'],
                  ['Time',     format(new Date(prediction.timestamp), 'HH:mm:ss')],
                ].map(([label, val]) => (
                  <div key={label} className="flex gap-1">
                    <span className="text-gray-600">{label}:</span>
                    <span className="font-mono text-gray-300">{val}</span>
                  </div>
                ))}
              </div>

              {/* Inference tags */}
              <div className="flex flex-wrap gap-2 text-[10px]">
                {[
                  { dot: '#10B981', text: `inference: ${prediction.inference_latency_ms}ms` },
                  { dot: '#3B82F6', text: '3-model ensemble' },
                  { dot: '#A78BFA', text: 'SHAP computed' },
                ].map(({ dot, text }) => (
                  <span key={text} className="flex items-center gap-1 text-gray-500">
                    <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: dot }} />
                    {text}
                  </span>
                ))}
              </div>

              {/* Explanation */}
              {prediction.natural_language_explanation && (
                <div className="rounded-lg border-l-2 border-emerald-500 bg-gray-800/60 px-4 py-3">
                  <p className="text-xs italic text-gray-300 leading-relaxed">
                    "{prediction.natural_language_explanation}"
                  </p>
                  <p className="mt-1.5 text-[10px] text-emerald-600">Powered by AI explanation</p>
                </div>
              )}

              {/* Uncertainty range bar */}
              {(prediction.pol_percentage !== undefined || true) && (() => {
                const lower = prediction.pol_pct - 0.18;
                const upper = prediction.pol_pct + 0.18;
                const rangeMin = 12, rangeMax = 22;
                const lPct = ((lower - rangeMin) / (rangeMax - rangeMin)) * 100;
                const uPct = ((upper - rangeMin) / (rangeMax - rangeMin)) * 100;
                const vPct = ((pol  - rangeMin) / (rangeMax - rangeMin)) * 100;

                return (
                  <div>
                    <p className="text-[10px] text-gray-600 mb-1.5">Uncertainty range</p>
                    <div className="relative h-2 rounded-full bg-gray-700">
                      {/* Range band */}
                      <div
                        className="absolute h-2 rounded-full bg-emerald-500/30"
                        style={{ left: `${lPct}%`, width: `${uPct - lPct}%` }}
                      />
                      {/* Pointer */}
                      <div
                        className="absolute top-1/2 -translate-y-1/2 h-3.5 w-0.5 rounded-full bg-white"
                        style={{ left: `${vPct}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[10px] font-mono text-gray-600 mt-1">
                      <span>{lower.toFixed(2)}%</span>
                      <span>{upper.toFixed(2)}%</span>
                    </div>
                  </div>
                );
              })()}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
