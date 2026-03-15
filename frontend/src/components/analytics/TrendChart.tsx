'use client';

import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, ReferenceLine,
} from 'recharts';
import { format, parseISO } from 'date-fns';
import type { TrendDataPoint } from '@/types';

interface Props {
  data: TrendDataPoint[];
  loading?: boolean;
}

export default function TrendChart({ data, loading }: Props) {
  if (loading) {
    return <div className="h-64 rounded-lg bg-gray-800 animate-pulse" />;
  }

  const formatted = data.map((d) => ({
    ...d,
    label: format(parseISO(d.timestamp), 'MM/dd'),
  }));

  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={formatted} margin={{ top: 5, right: 10, bottom: 5, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
        <XAxis dataKey="label" tick={{ fill: '#6b7280', fontSize: 11 }} />
        <YAxis
          tick={{ fill: '#6b7280', fontSize: 11 }}
          domain={['auto', 'auto']}
          unit="%"
        />
        <Tooltip
          contentStyle={{ background: '#111827', border: '1px solid #374151', borderRadius: 8 }}
          labelStyle={{ color: '#f9fafb' }}
          formatter={(v: number) => [`${v.toFixed(2)}%`, '']}
        />
        <ReferenceLine y={17.0} stroke="#22c55e" strokeDasharray="4 4" label={{ value: 'Grade A', fill: '#22c55e', fontSize: 10 }} />
        <ReferenceLine y={15.5} stroke="#eab308" strokeDasharray="4 4" label={{ value: 'Grade B', fill: '#eab308', fontSize: 10 }} />
        <Line type="monotone" dataKey="avg_pol" stroke="#22c55e" strokeWidth={2} dot={false} name="Avg Pol%" />
        <Line type="monotone" dataKey="max_pol" stroke="#6ee7b7" strokeWidth={1} dot={false} strokeDasharray="3 3" name="Max Pol%" />
        <Line type="monotone" dataKey="min_pol" stroke="#065f46" strokeWidth={1} dot={false} strokeDasharray="3 3" name="Min Pol%" />
      </LineChart>
    </ResponsiveContainer>
  );
}
