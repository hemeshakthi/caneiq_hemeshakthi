import type { AnalyticsSummary } from '@/types';
import { AlertTriangle, CheckCircle } from 'lucide-react';

interface Props { summary: AnalyticsSummary }

export default function StatsSummary({ summary }: Props) {
  const totalSessions = summary.trucks_graded ?? summary.total_sessions ?? 0;
  const avgPol        = summary.avg_pol_pct ?? summary.avg_pol_percentage ?? 0;
  const avgConf       = summary.avg_confidence ?? 0;
  const driftDetected = summary.drift_detected ?? false;

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
      <div className="card py-4">
        <div className="text-2xl font-bold text-white">{totalSessions.toLocaleString()}</div>
        <div className="text-xs text-gray-400 mt-1">Total Sessions</div>
      </div>
      <div className="card py-4">
        <div className="text-2xl font-bold text-caneiq-400">{avgPol.toFixed(2)}%</div>
        <div className="text-xs text-gray-400 mt-1">Avg Pol%</div>
      </div>
      <div className="card py-4">
        <div className="text-2xl font-bold text-white">{(avgConf * 100).toFixed(0)}%</div>
        <div className="text-xs text-gray-400 mt-1">Avg Confidence</div>
      </div>
      <div className="card py-4 flex items-center gap-3">
        {driftDetected ? (
          <AlertTriangle className="h-5 w-5 text-orange-400 shrink-0" />
        ) : (
          <CheckCircle className="h-5 w-5 text-green-400 shrink-0" />
        )}
        <div>
          <div className="text-sm font-semibold text-white">
            {driftDetected ? 'Drift Detected' : 'No Drift'}
          </div>
          <div className="text-xs text-gray-400">Model health</div>
        </div>
      </div>
    </div>
  );
}
