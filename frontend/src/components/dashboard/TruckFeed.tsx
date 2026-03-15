'use client';

import { useState, useEffect, useCallback } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { formatDistanceToNow } from 'date-fns';
import GradeBadge from '@/components/ui/GradeBadge';
import ConfidenceBar from '@/components/ui/ConfidenceBar';
import { GRADE_CONFIG } from '@/types';
import type { GradingResult } from '@/types';
import { Eye } from 'lucide-react';

type PolPrediction = GradingResult;

interface Props {
  predictions: PolPrediction[];
  onSelectTruck: (p: PolPrediction) => void;
}

/* Relative time cell — re-renders every 30s */
function RelativeTime({ timestamp }: { timestamp: string }) {
  const [label, setLabel] = useState('just now');
  const update = useCallback(() => {
    try {
      setLabel(formatDistanceToNow(new Date(timestamp), { addSuffix: true }));
    } catch { setLabel('—'); }
  }, [timestamp]);

  useEffect(() => {
    update();
    const id = setInterval(update, 30_000);
    return () => clearInterval(id);
  }, [update]);

  return <span className="font-mono text-[11px] text-gray-500 tabular-nums">{label}</span>;
}

const COLS = ['Truck ID', 'Weight', 'Pol%', 'Grade', 'Conf.', 'Zone', 'Time', ''];

export default function TruckFeed({ predictions, onSelectTruck }: Props) {
  return (
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-heading text-sm font-semibold text-gray-300">Live Truck Feed</h3>
        <span className="font-mono text-xs text-gray-600">{predictions.length} trucks</span>
      </div>

      <div className="overflow-x-auto -mx-6">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-gray-800">
              {COLS.map((c) => (
                <th key={c} className="px-4 py-2 text-left text-[10px] font-semibold uppercase tracking-wider text-gray-600">
                  {c}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            <AnimatePresence initial={false}>
              {predictions.map((p) => {
                const pol   = p.pol_pct;
                const color = GRADE_CONFIG[p.grade]?.color ?? '#6b7280';

                return (
                  <motion.tr
                    key={p.session_id}
                    initial={{ x: 60, opacity: 0 }}
                    animate={{ x: 0, opacity: 1 }}
                    exit={{ x: -40, opacity: 0 }}
                    transition={{ type: 'spring', stiffness: 280, damping: 28 }}
                    onClick={() => onSelectTruck(p)}
                    className="border-b border-gray-800/60 hover:bg-white/[0.03] cursor-pointer transition-colors"
                  >
                    {/* Truck ID */}
                    <td className="px-4 py-2.5">
                      <span className="font-mono font-semibold text-gray-200">{p.truck_id}</span>
                    </td>

                    {/* Weight */}
                    <td className="px-4 py-2.5">
                      <span className="font-mono text-gray-400">
                        {p.truck_weight_tonnes ? `${p.truck_weight_tonnes}T` : '—'}
                      </span>
                    </td>

                    {/* Pol% */}
                    <td className="px-4 py-2.5">
                      <span className="font-mono font-semibold tabular-nums" style={{ color }}>
                        {pol.toFixed(2)}%
                      </span>
                    </td>

                    {/* Grade */}
                    <td className="px-4 py-2.5">
                      <GradeBadge grade={p.grade} size="sm" />
                    </td>

                    {/* Confidence */}
                    <td className="px-4 py-2.5">
                      <ConfidenceBar confidence={p.confidence} width={56} />
                    </td>

                    {/* Zone */}
                    <td className="px-4 py-2.5">
                      <span className="text-gray-500">{p.field_zone ?? '—'}</span>
                    </td>

                    {/* Time */}
                    <td className="px-4 py-2.5">
                      <RelativeTime timestamp={p.timestamp} />
                    </td>

                    {/* Action */}
                    <td className="px-4 py-2.5">
                      <button
                        onClick={(e) => { e.stopPropagation(); onSelectTruck(p); }}
                        className="flex items-center gap-1 rounded-md border border-gray-700 px-2 py-1 text-[10px] text-gray-400 hover:border-emerald-700 hover:text-emerald-400 transition-colors"
                      >
                        <Eye className="h-3 w-3" /> Explain
                      </button>
                    </td>
                  </motion.tr>
                );
              })}
            </AnimatePresence>

            {predictions.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-12 text-center text-sm text-gray-600 italic">
                  Waiting for truck arrivals… click "New Grading" to simulate one.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
