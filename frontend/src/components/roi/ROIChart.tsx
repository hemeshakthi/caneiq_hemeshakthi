'use client';

import { motion } from 'framer-motion';
import type { ROIResult } from '@/types';
import { DollarSign, Clock, TrendingUp } from 'lucide-react';

interface Props { result: ROIResult }

function fmt(n: number) {
  return n >= 1_000_000
    ? `$${(n / 1_000_000).toFixed(2)}M`
    : n >= 1_000
    ? `$${(n / 1_000).toFixed(1)}K`
    : `$${n.toFixed(0)}`;
}

export default function ROIChart({ result }: Props) {
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="card space-y-5">
      <h2 className="text-lg font-semibold text-white flex items-center gap-2">
        <TrendingUp className="h-5 w-5 text-caneiq-400" /> ROI Summary
      </h2>

      {/* Big number */}
      <div className="text-center py-4">
        <div className="text-4xl font-black text-caneiq-400">{result.roi_percentage.toFixed(0)}%</div>
        <div className="text-sm text-gray-400 mt-1">Return on Investment</div>
        <div className="text-2xl font-bold text-white mt-2">{fmt(result.total_roi)} net gain</div>
        <div className="text-xs text-gray-500 mt-1">over {result.period_days} days</div>
      </div>

      {/* Breakdown */}
      <div className="space-y-3">
        {[
          { label: 'Revenue gain (accuracy)', value: fmt(result.revenue_gain_total), icon: <DollarSign className="h-4 w-4 text-green-400" /> },
          { label: 'Manual grading cost saved', value: fmt(result.manual_grading_cost_saved), icon: <DollarSign className="h-4 w-4 text-blue-400" /> },
          { label: 'Pol accuracy gain', value: `+${(result.pol_accuracy_gain * 100).toFixed(2)}%`, icon: <TrendingUp className="h-4 w-4 text-caneiq-400" /> },
          { label: 'Payback period', value: `${result.payback_days} days`, icon: <Clock className="h-4 w-4 text-yellow-400" /> },
          { label: 'Annual projected gain', value: fmt(result.annual_projected_gain), icon: <DollarSign className="h-4 w-4 text-purple-400" /> },
        ].map(({ label, value, icon }) => (
          <div key={label} className="flex items-center justify-between p-3 rounded-lg bg-gray-800/50">
            <div className="flex items-center gap-2 text-sm text-gray-400">
              {icon} {label}
            </div>
            <span className="text-sm font-semibold text-white">{value}</span>
          </div>
        ))}
      </div>

      <div className="text-xs text-gray-600 text-center">
        CaneIQ MAE ±{result.ai_pol_mae}% vs. baseline ±{result.baseline_pol_mae}%
      </div>
    </motion.div>
  );
}
