'use client';

import { ReactNode } from 'react';

interface Props {
  title: string;
  value: string | number;
  sublabel?: string;
  icon?: ReactNode;
  trend?: { value: number; label: string };
  color?: 'emerald' | 'amber' | 'violet' | 'blue' | 'red';
  loading?: boolean;
}

const colorMap = {
  emerald: 'text-emerald-400',
  amber:   'text-amber-400',
  violet:  'text-violet-400',
  blue:    'text-blue-400',
  red:     'text-red-400',
};

export default function MetricCard({ title, value, sublabel, icon, trend, color = 'emerald', loading }: Props) {
  if (loading) {
    return (
      <div className="card">
        <div className="h-3 w-24 skeleton rounded mb-4" />
        <div className="h-8 w-32 skeleton rounded mb-2" />
        <div className="h-3 w-20 skeleton rounded" />
      </div>
    );
  }

  return (
    <div className="metric-card">
      <div className="flex items-start justify-between mb-2">
        <span className="text-xs font-medium uppercase tracking-wider text-gray-500">{title}</span>
        {icon && <span className="text-gray-400">{icon}</span>}
      </div>
      <div className={`font-mono text-2xl font-bold tabular-nums mb-1 ${colorMap[color]}`}>
        {value}
      </div>
      {sublabel && <p className="text-xs text-gray-600">{sublabel}</p>}
      {trend && (
        <div className={`flex items-center gap-1 mt-1 text-xs font-medium
          ${trend.value >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
          <span>{trend.value >= 0 ? '↑' : '↓'}</span>
          <span>{Math.abs(trend.value).toFixed(1)}% {trend.label}</span>
        </div>
      )}
    </div>
  );
}
