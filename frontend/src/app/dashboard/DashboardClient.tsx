'use client';

import { useQuery } from '@tanstack/react-query';
import { analyticsApi, alertsApi } from '@/lib/api';
import MetricCard from '@/components/dashboard/MetricCard';
import GradeDistributionChart from '@/components/dashboard/GradeDistributionChart';
import RecentGradings from '@/components/dashboard/RecentGradings';
import { CANEIQ_METRICS } from '@/lib/constants';
import { Activity, AlertTriangle, BarChart2, CheckCircle, Leaf, Zap } from 'lucide-react';

export default function DashboardClient() {
  const { data: summary, isLoading } = useQuery({
    queryKey: ['analytics-summary', 30],
    queryFn: () => analyticsApi.getSummary(30),
    refetchInterval: 30_000,
  });

  const { data: alertStats } = useQuery({
    queryKey: ['alert-stats'],
    queryFn: alertsApi.getStats,
    refetchInterval: 30_000,
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-white">Dashboard</h1>
        <p className="text-gray-400 text-sm mt-1">Real-time sugarcane grading overview — last 30 days</p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          title="Total Sessions"
          value={summary?.total_sessions?.toLocaleString() ?? '—'}
          icon={<Leaf className="h-5 w-5 text-caneiq-400" />}
          loading={isLoading}
        />
        <MetricCard
          title="Avg Pol%"
          value={summary ? `${(summary.avg_pol_percentage ?? summary.avg_pol_pct ?? 0).toFixed(2)}%` : '—'}
          subtitle="Model MAE ±0.18%"
          icon={<Activity className="h-5 w-5 text-blue-400" />}
          loading={isLoading}
        />
        <MetricCard
          title="Model Latency"
          value={`${CANEIQ_METRICS.latency_ms} ms`}
          subtitle="p95 end-to-end"
          icon={<Zap className="h-5 w-5 text-yellow-400" />}
        />
        <MetricCard
          title="Active Alerts"
          value={String(alertStats?.unresolved ?? '—')}
          subtitle={(alertStats?.unresolved ?? 0) > 0 ? 'Needs attention' : 'All clear'}
          icon={
            (alertStats?.unresolved ?? 0) > 0
              ? <AlertTriangle className="h-5 w-5 text-orange-400" />
              : <CheckCircle className="h-5 w-5 text-green-400" />
          }
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <GradeDistributionChart distribution={summary?.grade_distribution} loading={isLoading} />
        <RecentGradings />
      </div>

      {/* Model Performance */}
      <div className="card">
        <h2 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
          <BarChart2 className="h-5 w-5 text-caneiq-400" />
          Model Performance Benchmarks
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
          {[
            { label: 'MAE (Pol%)', value: `±${CANEIQ_METRICS.mae}` },
            { label: 'RMSE',       value: CANEIQ_METRICS.rmse },
            { label: 'R² Score',   value: CANEIQ_METRICS.r2 },
            { label: 'Latency',    value: `${CANEIQ_METRICS.latency_ms}ms` },
            { label: 'Grade Acc.', value: `${CANEIQ_METRICS.grade_accuracy}%` },
          ].map(({ label, value }) => (
            <div key={label} className="text-center p-3 rounded-lg bg-gray-800/50">
              <div className="text-xl font-bold text-caneiq-400">{value}</div>
              <div className="text-xs text-gray-400 mt-1">{label}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
