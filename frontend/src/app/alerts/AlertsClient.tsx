'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { alertsApi } from '@/lib/api';
import AlertList from '@/components/alerts/AlertList';
import toast from 'react-hot-toast';

export default function AlertsClient() {
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['alerts'],
    queryFn: () => alertsApi.list(),
    refetchInterval: 15_000,
  });

  const resolveMutation = useMutation({
    mutationFn: alertsApi.resolve,
    onSuccess: () => {
      toast.success('Alert resolved');
      qc.invalidateQueries({ queryKey: ['alerts'] });
    },
    onError: () => toast.error('Failed to resolve alert'),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Alerts</h1>
          <p className="text-gray-400 text-sm mt-1">
            System alerts — drift detection, low confidence, sensor anomalies
          </p>
        </div>
        <span className="badge bg-orange-500/20 text-orange-400">
          {data?.alerts.filter((a) => !a.is_resolved).length ?? 0} unresolved
        </span>
      </div>
      <AlertList
        alerts={data?.alerts ?? []}
        loading={isLoading}
        onResolve={(id) => resolveMutation.mutate(id)}
      />
    </div>
  );
}
