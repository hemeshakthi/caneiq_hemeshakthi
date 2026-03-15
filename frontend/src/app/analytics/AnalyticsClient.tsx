'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { analyticsApi } from '@/lib/api';
import TrendChart from '@/components/analytics/TrendChart';
import StatsSummary from '@/components/analytics/StatsSummary';

type Period = 'hourly' | 'daily' | 'weekly';

export default function AnalyticsClient() {
  const [period, setPeriod] = useState<Period>('daily');
  const [days, setDays] = useState(30);

  const { data: trends, isLoading: trendsLoading } = useQuery({
    queryKey: ['trends', period, days],
    queryFn: () => analyticsApi.getTrends(period, days),
  });

  const { data: summary } = useQuery({
    queryKey: ['summary', days],
    queryFn: () => analyticsApi.getSummary(days),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Analytics</h1>
          <p className="text-gray-400 text-sm mt-1">Historical Pol% trends and quality analysis</p>
        </div>
        <div className="flex gap-2">
          {(['7', '30', '90'] as const).map((d) => (
            <button
              key={d}
              onClick={() => setDays(Number(d))}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                days === Number(d)
                  ? 'bg-caneiq-600 text-white'
                  : 'bg-gray-800 text-gray-400 hover:bg-gray-700'
              }`}
            >
              {d}d
            </button>
          ))}
        </div>
      </div>

      {summary && <StatsSummary summary={summary} />}

      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-white">Pol% Trend</h2>
          <div className="flex gap-1">
            {(['hourly', 'daily', 'weekly'] as Period[]).map((p) => (
              <button
                key={p}
                onClick={() => setPeriod(p)}
                className={`px-3 py-1 rounded text-xs font-medium transition-colors capitalize ${
                  period === p ? 'bg-caneiq-600/30 text-caneiq-400' : 'text-gray-500 hover:text-gray-300'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>
        <TrendChart data={trends?.data_points ?? []} loading={trendsLoading} />
      </div>
    </div>
  );
}
