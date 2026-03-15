'use client';

import { PieChart, Pie, Cell, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { GRADE_COLORS } from '@/lib/constants';
import type { Grade } from '@/types';

interface Props {
  distribution?: Record<Grade, number>;
  loading?: boolean;
}

export default function GradeDistributionChart({ distribution, loading }: Props) {
  const data = distribution
    ? Object.entries(distribution).map(([grade, count]) => ({ name: `Grade ${grade}`, value: count, grade }))
    : [];

  return (
    <div className="card">
      <h2 className="text-lg font-semibold text-white mb-4">Grade Distribution</h2>
      {loading || data.length === 0 ? (
        <div className="h-48 rounded-lg bg-gray-800 animate-pulse" />
      ) : (
        <ResponsiveContainer width="100%" height={220}>
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} label>
              {data.map((entry) => (
                <Cell key={entry.grade} fill={GRADE_COLORS[entry.grade] ?? '#6b7280'} />
              ))}
            </Pie>
            <Tooltip
              contentStyle={{ background: '#111827', border: '1px solid #374151', borderRadius: 8 }}
              labelStyle={{ color: '#f9fafb' }}
            />
            <Legend />
          </PieChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}
