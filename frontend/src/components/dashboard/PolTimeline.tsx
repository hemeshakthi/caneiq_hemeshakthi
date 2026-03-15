'use client';

import {
  ComposedChart,
  Area,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  ReferenceLine,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import type { TimelinePoint } from '@/types';

interface Props {
  data: TimelinePoint[];
  isLoading?: boolean;
}

const CustomTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;
  const d = payload[0]?.payload as TimelinePoint;
  return (
    <div className="rounded-lg border border-gray-700 bg-gray-900 p-3 text-xs shadow-lg">
      <p className="font-semibold text-gray-200 mb-1">{label}</p>
      <p className="font-mono text-emerald-400">Avg Pol%: {d.avg_pol?.toFixed(2) ?? '—'}</p>
      <p className="font-mono text-gray-400">Trucks: {d.truck_count ?? 0}</p>
    </div>
  );
};

export default function PolTimeline({ data, isLoading }: Props) {
  if (isLoading) {
    return (
      <div className="card min-h-[260px]">
        <div className="h-5 w-32 skeleton rounded mb-4" />
        <div className="h-48 skeleton rounded" />
      </div>
    );
  }

  return (
    <div className="card">
      <h3 className="font-heading text-sm font-semibold text-gray-300 mb-4">Pol% Timeline</h3>

      <ResponsiveContainer width="100%" height={220}>
        <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -10 }}>
          <defs>
            <linearGradient id="polGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%"  stopColor="#10B981" stopOpacity={0.25} />
              <stop offset="95%" stopColor="#10B981" stopOpacity={0}    />
            </linearGradient>
          </defs>

          <CartesianGrid strokeDasharray="3 3" stroke="#1F2937" vertical={false} />

          <XAxis
            dataKey="label"
            tick={{ fill: '#6B7280', fontSize: 10 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            domain={[12, 22]}
            tick={{ fill: '#6B7280', fontSize: 10 }}
            axisLine={false}
            tickLine={false}
            unit="%"
          />

          <Tooltip content={<CustomTooltip />} />

          {/* Grade reference lines */}
          <ReferenceLine y={18.5} stroke="#A78BFA" strokeDasharray="4 3" strokeWidth={1}
            label={{ value: 'Premium', position: 'right', fill: '#A78BFA', fontSize: 9 }} />
          <ReferenceLine y={17.0} stroke="#10B981" strokeDasharray="4 3" strokeWidth={1}
            label={{ value: 'Grade A', position: 'right', fill: '#10B981', fontSize: 9 }} />
          <ReferenceLine y={15.5} stroke="#3B82F6" strokeDasharray="4 3" strokeWidth={1}
            label={{ value: 'Grade B', position: 'right', fill: '#3B82F6', fontSize: 9 }} />

          <Area
            type="monotone"
            dataKey="avg_pol"
            stroke="#10B981"
            strokeWidth={2}
            fill="url(#polGradient)"
            dot={false}
            activeDot={{ r: 4, fill: '#10B981', stroke: '#0A0E1A', strokeWidth: 2 }}
          />

          <Line
            type="monotone"
            dataKey="avg_pol"
            stroke="#10B981"
            strokeWidth={2}
            dot={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
