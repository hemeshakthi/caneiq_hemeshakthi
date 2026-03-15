'use client';

import { useQuery } from '@tanstack/react-query';
import { gradingApi } from '@/lib/api';
import { GRADE_COLORS } from '@/lib/constants';
import { formatDistanceToNow } from 'date-fns';

export default function RecentGradings() {
  const { data, isLoading } = useQuery({
    queryKey: ['recent-sessions'],
    queryFn: () => gradingApi.listSessions(1, 8),
    refetchInterval: 15_000,
  });

  return (
    <div className="card">
      <h2 className="text-lg font-semibold text-white mb-4">Recent Gradings</h2>
      {isLoading ? (
        <div className="space-y-3">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="h-10 rounded-lg bg-gray-800 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          {data?.sessions.map((s) => (
            <div key={s.id} className="flex items-center justify-between p-2.5 rounded-lg bg-gray-800/50 hover:bg-gray-800 transition-colors">
              <div>
                <span className="text-sm font-medium text-gray-200">{s.truck_id}</span>
                <span className="text-xs text-gray-500 ml-2">
                  {formatDistanceToNow(new Date(s.created_at ?? s.timestamp), { addSuffix: true })}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm font-mono text-gray-300">{(s.pol_percentage ?? s.pol_pct ?? 0).toFixed(2)}%</span>
                <span
                  className="badge text-xs font-bold"
                  style={{ color: GRADE_COLORS[s.grade], background: `${GRADE_COLORS[s.grade]}20` }}
                >
                  {s.grade}
                </span>
              </div>
            </div>
          ))}
          {(!data?.sessions || data.sessions.length === 0) && (
            <p className="text-gray-500 text-sm text-center py-8">No grading sessions yet</p>
          )}
        </div>
      )}
    </div>
  );
}
