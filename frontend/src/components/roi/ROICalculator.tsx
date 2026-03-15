'use client';

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { roiApi } from '@/lib/api';
import type { ROIInput, ROIResult } from '@/types';
import toast from 'react-hot-toast';
import { TrendingUp, Loader2 } from 'lucide-react';

interface Props { onResult: (r: ROIResult) => void }

export default function ROICalculator({ onResult }: Props) {
  const [form, setForm] = useState<ROIInput>({
    daily_trucks: 200,
    avg_weight_tonnes: 25,
    cane_price_per_tonne: 45,
    manual_grading_cost_per_truck: 2.5,
    baseline_pol_error: 0.45,
    days: 365,
  });

  const mutation = useMutation({
    mutationFn: roiApi.calculate,
    onSuccess: onResult,
    onError: (err: Error) => toast.error(err.message),
  });

  const numField = (key: keyof ROIInput, label: string, step = '1') => (
    <div>
      <label className="block text-sm font-medium text-gray-300 mb-1">{label}</label>
      <input
        type="number"
        step={step}
        value={form[key] as number}
        onChange={(e) => setForm({ ...form, [key]: Number(e.target.value) })}
        className="w-full px-3 py-2 rounded-lg bg-gray-800 border border-gray-700 text-gray-100
                   focus:outline-none focus:border-caneiq-500 focus:ring-1 focus:ring-caneiq-500 text-sm"
      />
    </div>
  );

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); mutation.mutate(form); }}
      className="card space-y-4"
    >
      <div className="flex items-center gap-2 mb-2">
        <TrendingUp className="h-5 w-5 text-caneiq-400" />
        <h2 className="text-lg font-semibold text-white">ROI Parameters</h2>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {numField('daily_trucks', 'Daily Trucks')}
        {numField('avg_weight_tonnes', 'Avg Weight (t)', '0.1')}
        {numField('cane_price_per_tonne', 'Cane Price ($/t)', '0.01')}
        {numField('manual_grading_cost_per_truck', 'Manual Cost ($/truck)', '0.01')}
        {numField('baseline_pol_error', 'Baseline MAE (%)', '0.01')}
        {numField('days', 'Period (days)')}
      </div>

      <button type="submit" disabled={mutation.isPending} className="btn-primary w-full justify-center py-2.5">
        {mutation.isPending ? <><Loader2 className="h-4 w-4 animate-spin" /> Calculating…</> : 'Calculate ROI'}
      </button>
    </form>
  );
}
