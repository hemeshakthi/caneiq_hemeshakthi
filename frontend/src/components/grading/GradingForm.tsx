'use client';

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { gradingApi } from '@/lib/api';
import { useGradingStore } from '@/store';
import { SUGARCANE_VARIETIES } from '@/lib/constants';
import toast from 'react-hot-toast';
import type { GradingResult, SensorReading } from '@/types';
import { FlaskConical, Loader2 } from 'lucide-react';

interface Props {
  onResult: (r: GradingResult) => void;
}

export default function GradingForm({ onResult }: Props) {
  const { setLastResult, setIsGrading } = useGradingStore();

  const [form, setForm] = useState<Partial<SensorReading>>({
    truck_id: '',
    variety: 'Co-86032',
    brix: undefined,
    moisture: undefined,
    fiber_percentage: undefined,
    weight_tonnes: undefined,
    temperature: undefined,
  });

  const mutation = useMutation({
    mutationFn: gradingApi.predict,
    onMutate: () => setIsGrading(true),
    onSuccess: (data) => {
      setLastResult(data);
      onResult(data);
      toast.success(`Grade ${data.grade} — Pol% ${(data.pol_percentage ?? data.pol_pct ?? 0).toFixed(2)}`);
    },
    onError: (err: Error) => toast.error(err.message),
    onSettled: () => setIsGrading(false),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.truck_id) return toast.error('Truck ID is required');
    mutation.mutate(form as SensorReading);
  };

  const field = (
    key: keyof SensorReading,
    label: string,
    type = 'number',
    placeholder = ''
  ) => (
    <div>
      <label className="block text-sm font-medium text-gray-300 mb-1">{label}</label>
      <input
        type={type}
        value={(form[key] as string | number | undefined) ?? ''}
        onChange={(e) => setForm({ ...form, [key]: type === 'number' ? (e.target.value ? Number(e.target.value) : undefined) : e.target.value })}
        placeholder={placeholder}
        className="w-full px-3 py-2 rounded-lg bg-gray-800 border border-gray-700 text-gray-100
                   placeholder-gray-500 focus:outline-none focus:border-caneiq-500 focus:ring-1 focus:ring-caneiq-500 text-sm"
      />
    </div>
  );

  return (
    <form onSubmit={handleSubmit} className="card space-y-4">
      <div className="flex items-center gap-2 mb-2">
        <FlaskConical className="h-5 w-5 text-caneiq-400" />
        <h2 className="text-lg font-semibold text-white">Sensor Input</h2>
      </div>

      {field('truck_id', 'Truck ID *', 'text', 'e.g. TRK-001')}
      {field('farmer_id', 'Farmer ID', 'text', 'Optional')}

      <div>
        <label className="block text-sm font-medium text-gray-300 mb-1">Variety</label>
        <select
          value={form.variety ?? ''}
          onChange={(e) => setForm({ ...form, variety: e.target.value })}
          className="w-full px-3 py-2 rounded-lg bg-gray-800 border border-gray-700 text-gray-100
                     focus:outline-none focus:border-caneiq-500 focus:ring-1 focus:ring-caneiq-500 text-sm"
        >
          {SUGARCANE_VARIETIES.map((v) => (
            <option key={v} value={v}>{v}</option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {field('brix', 'Brix (%)', 'number', '18.0')}
        {field('moisture', 'Moisture (%)', 'number', '72.0')}
        {field('fiber_percentage', 'Fiber (%)', 'number', '13.0')}
        {field('weight_tonnes', 'Weight (t)', 'number', '25.0')}
        {field('temperature', 'Temp (°C)', 'number', '32.0')}
      </div>

      <button
        type="submit"
        disabled={mutation.isPending}
        className="btn-primary w-full justify-center py-2.5"
      >
        {mutation.isPending ? (
          <><Loader2 className="h-4 w-4 animate-spin" /> Predicting…</>
        ) : (
          'Predict Grade'
        )}
      </button>
    </form>
  );
}
