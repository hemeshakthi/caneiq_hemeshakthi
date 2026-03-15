'use client';

import { motion } from 'framer-motion';
import { GRADE_COLORS, GRADE_LABELS } from '@/lib/constants';
import type { GradingResult } from '@/types';
import { AlertCircle, CheckCircle, Clock, Lightbulb, Zap } from 'lucide-react';

interface Props { result: GradingResult }

export default function GradeResult({ result }: Props) {
  const color = GRADE_COLORS[result.grade] ?? '#6b7280';

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="card space-y-5"
    >
      {/* Grade hero */}
      <div className="text-center py-4">
        <div
          className="inline-flex items-center justify-center h-24 w-24 rounded-full mb-3 text-4xl font-black"
          style={{ background: `${color}20`, color, border: `2px solid ${color}40` }}
        >
          {result.grade}
        </div>
        <div className="text-3xl font-bold text-white">{result.pol_percentage.toFixed(2)}% Pol</div>
        <div className="text-sm text-gray-400 mt-1">{GRADE_LABELS[result.grade]}</div>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-3 gap-3">
        <div className="text-center p-2 rounded-lg bg-gray-800/50">
          <div className="text-lg font-bold text-white">{(result.confidence * 100).toFixed(0)}%</div>
          <div className="text-xs text-gray-500">Confidence</div>
        </div>
        <div className="text-center p-2 rounded-lg bg-gray-800/50">
          <div className="text-lg font-bold text-white">{result.processing_time_ms.toFixed(0)}ms</div>
          <div className="text-xs text-gray-500">Latency</div>
        </div>
        <div className="text-center p-2 rounded-lg bg-gray-800/50">
          <div className="text-sm font-bold text-white">{result.confidence_band}</div>
          <div className="text-xs text-gray-500">Band</div>
        </div>
      </div>

      {/* Recommendations */}
      {result.recommendations.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-gray-300 flex items-center gap-1.5">
            <Lightbulb className="h-4 w-4 text-yellow-400" /> Recommendations
          </h3>
          {result.recommendations.map((rec, i) => (
            <div key={i} className="flex gap-2 text-xs text-gray-400 p-2 rounded-lg bg-yellow-500/5 border border-yellow-500/10">
              <CheckCircle className="h-3.5 w-3.5 text-yellow-400 mt-0.5 shrink-0" />
              {rec}
            </div>
          ))}
        </div>
      )}

      {/* Alerts */}
      {result.alerts.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-gray-300 flex items-center gap-1.5">
            <AlertCircle className="h-4 w-4 text-orange-400" /> Alerts
          </h3>
          {result.alerts.map((alert, i) => (
            <div key={i} className="flex gap-2 text-xs text-gray-400 p-2 rounded-lg bg-orange-500/5 border border-orange-500/10">
              <AlertCircle className="h-3.5 w-3.5 text-orange-400 mt-0.5 shrink-0" />
              {alert}
            </div>
          ))}
        </div>
      )}

      <div className="text-xs text-gray-600 flex items-center gap-1 pt-1">
        <Zap className="h-3 w-3" />
        Model {result.model_version} · Session {result.session_id.slice(0, 8)}
      </div>
    </motion.div>
  );
}
