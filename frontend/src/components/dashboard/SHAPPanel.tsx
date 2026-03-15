'use client';

import { motion, AnimatePresence } from 'framer-motion';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  Cell, ReferenceLine, ResponsiveContainer,
} from 'recharts';
import { X } from 'lucide-react';
import GradeBadge from '@/components/ui/GradeBadge';
import type { GradingResult, SHAPItem } from '@/types';

type PolPrediction = GradingResult;

interface Props {
  prediction: PolPrediction | null;
  onClose: () => void;
}

/* snake_case → Title Case, max 28 chars */
function displayName(name: string) {
  return name
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
    .slice(0, 28);
}

const CustomTooltip = ({ active, payload }: any) => {
  if (!active || !payload?.length) return null;
  const item: SHAPItem = payload[0]?.payload;
  return (
    <div className="rounded-lg border border-gray-700 bg-gray-900 p-3 text-xs shadow-xl max-w-[200px]">
      <p className="font-semibold text-gray-100 mb-1">{displayName(item.feature_name)}</p>
      <p className="font-mono text-gray-400">Feature value: <span className="text-gray-200">{item.feature_value.toFixed(3)}</span></p>
      <p className="font-mono" style={{ color: item.shap_value >= 0 ? '#10B981' : '#EF4444' }}>
        SHAP: {item.shap_value >= 0 ? '+' : ''}{item.shap_value.toFixed(4)}
      </p>
      <p className="mt-1 text-gray-600">{item.direction === 'positive' ? '↑ increases Pol%' : '↓ decreases Pol%'}</p>
    </div>
  );
};

export default function SHAPPanel({ prediction, onClose }: Props) {
  const shap = prediction?.shap_data ?? [];
  // Sort by absolute SHAP value descending, take top 10
  const sorted = [...shap].sort((a, b) => Math.abs(b.shap_value) - Math.abs(a.shap_value)).slice(0, 10);
  const weights = prediction?.modality_weights ?? {};

  return (
    <AnimatePresence>
      {prediction && (
        <>
          {/* Backdrop */}
          <motion.div
            key="backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[2px]"
          />

          {/* Panel */}
          <motion.div
            key="panel"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 300, damping: 34 }}
            className="fixed right-0 top-0 bottom-0 z-50 w-[380px] flex flex-col border-l border-gray-800 bg-[#0d1117] overflow-y-auto"
          >
            {/* Header */}
            <div className="flex items-start justify-between border-b border-gray-800 p-5">
              <div className="space-y-1.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-600">
                  Prediction Explanation
                </p>
                <p className="font-mono text-sm font-semibold text-gray-100">
                  {prediction.truck_id}
                </p>
                <div className="flex items-center gap-2">
                  <GradeBadge grade={prediction.grade} size="sm" />
                  <span className="font-mono text-lg font-bold text-white">
                    {prediction.pol_pct.toFixed(2)}% Pol
                  </span>
                </div>
              </div>
              <button
                onClick={onClose}
                className="rounded-lg p-1.5 text-gray-500 hover:text-gray-200 hover:bg-gray-800 transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* SHAP waterfall chart */}
            <div className="p-5 border-b border-gray-800">
              <p className="text-xs font-semibold text-gray-400 mb-3">SHAP Feature Contributions</p>

              {sorted.length === 0 ? (
                <p className="text-xs text-gray-600 italic">No SHAP data available</p>
              ) : (
                <ResponsiveContainer width="100%" height={sorted.length * 32 + 40}>
                  <BarChart
                    data={sorted}
                    layout="vertical"
                    margin={{ top: 0, right: 16, bottom: 0, left: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#1F2937" horizontal={false} />
                    <XAxis
                      type="number"
                      tick={{ fill: '#6B7280', fontSize: 9 }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => v.toFixed(2)}
                    />
                    <YAxis
                      type="category"
                      dataKey="feature_name"
                      width={110}
                      tick={{ fill: '#9CA3AF', fontSize: 9 }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={displayName}
                    />
                    <Tooltip content={<CustomTooltip />} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
                    <ReferenceLine x={0} stroke="#374151" strokeWidth={1} />
                    <Bar dataKey="shap_value" radius={[0, 2, 2, 0]} maxBarSize={18}>
                      {sorted.map((entry, i) => (
                        <Cell
                          key={i}
                          fill={entry.shap_value >= 0 ? '#10B981' : '#EF4444'}
                          opacity={0.85}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>

            {/* Natural language explanation */}
            {prediction.natural_language_explanation && (
              <div className="p-5 border-b border-gray-800">
                <p className="text-xs font-semibold text-gray-400 mb-3">Natural Language Explanation</p>
                <p className="text-sm italic text-gray-300 leading-relaxed">
                  "{prediction.natural_language_explanation}"
                </p>
              </div>
            )}

            {/* Model consensus */}
            <div className="p-5">
              <p className="text-xs font-semibold text-gray-400 mb-3">Model Consensus</p>

              <div className="grid grid-cols-3 gap-2 mb-3">
                {[
                  { label: 'XGBoost', val: prediction.xgb_prediction,   color: '#10B981' },
                  { label: 'Ridge',   val: prediction.ridge_prediction,  color: '#3B82F6' },
                  { label: 'Image',   val: prediction.image_prediction,  color: '#F59E0B' },
                ].map(({ label, val, color }) => (
                  <div key={label} className="rounded-lg bg-gray-800/60 p-2 text-center">
                    <div className="font-mono text-sm font-bold tabular-nums" style={{ color }}>
                      {val != null ? val.toFixed(2) : '—'}
                    </div>
                    <div className="text-[10px] text-gray-600 mt-0.5">{label}</div>
                  </div>
                ))}
              </div>

              {/* Modality weight bar */}
              {Object.keys(weights).length > 0 && (
                <div>
                  <p className="text-[10px] text-gray-600 mb-1.5">Modality weights</p>
                  <div className="flex h-2 rounded-full overflow-hidden">
                    {[
                      { key: 'xgboost', color: '#10B981' },
                      { key: 'ridge',   color: '#3B82F6' },
                      { key: 'image',   color: '#F59E0B' },
                    ].map(({ key, color }) => {
                      const w = weights[key] ?? 0;
                      return (
                        <div
                          key={key}
                          style={{ width: `${(w * 100).toFixed(1)}%`, backgroundColor: color }}
                          title={`${key}: ${(w * 100).toFixed(0)}%`}
                        />
                      );
                    })}
                  </div>
                  <div className="flex justify-between mt-1 text-[10px] font-mono text-gray-600">
                    {[
                      { key: 'xgboost', color: '#10B981', label: 'XGB' },
                      { key: 'ridge',   color: '#3B82F6', label: 'Ridge' },
                      { key: 'image',   color: '#F59E0B', label: 'Img' },
                    ].map(({ key, color, label }) => (
                      <span key={key} style={{ color }}>
                        {label} {((weights[key] ?? 0) * 100).toFixed(0)}%
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
