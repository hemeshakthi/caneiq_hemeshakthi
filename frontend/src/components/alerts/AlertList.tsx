'use client';

import { motion, AnimatePresence } from 'framer-motion';
import { formatDistanceToNow } from 'date-fns';
import type { Alert } from '@/types';
import { SEVERITY_COLORS } from '@/lib/constants';
import { CheckCircle, AlertTriangle, Bell } from 'lucide-react';

interface Props {
  alerts: Alert[];
  loading?: boolean;
  onResolve: (id: string) => void;
}

const SEVERITY_ICONS: Record<string, React.ReactNode> = {
  LOW:      <Bell className="h-4 w-4" />,
  MEDIUM:   <AlertTriangle className="h-4 w-4" />,
  HIGH:     <AlertTriangle className="h-4 w-4" />,
  CRITICAL: <AlertTriangle className="h-4 w-4" />,
};

export default function AlertList({ alerts, loading, onResolve }: Props) {
  if (loading) {
    return (
      <div className="space-y-3">
        {[...Array(5)].map((_, i) => (
          <div key={i} className="h-16 rounded-xl bg-gray-800 animate-pulse" />
        ))}
      </div>
    );
  }

  if (alerts.length === 0) {
    return (
      <div className="card text-center py-12">
        <CheckCircle className="h-10 w-10 text-green-400 mx-auto mb-3" />
        <p className="text-gray-400">All clear — no alerts</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <AnimatePresence>
        {alerts.map((alert) => {
          const color = SEVERITY_COLORS[alert.severity] ?? '#6b7280';
          return (
            <motion.div
              key={alert.id}
              layout
              initial={{ opacity: 0, y: -5 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, height: 0 }}
              className={`card flex items-start gap-4 ${alert.is_resolved ? 'opacity-50' : ''}`}
            >
              <div style={{ color }} className="mt-0.5 shrink-0">
                {SEVERITY_ICONS[alert.severity]}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className="badge text-xs"
                    style={{ color, background: `${color}20` }}
                  >
                    {alert.severity}
                  </span>
                  <span className="text-sm font-semibold text-white truncate">{alert.title}</span>
                </div>
                <p className="text-xs text-gray-400 mt-1 line-clamp-2">{alert.message}</p>
                <p className="text-xs text-gray-600 mt-1">
                  {formatDistanceToNow(new Date(alert.created_at), { addSuffix: true })}
                </p>
              </div>
              {!alert.is_resolved && (
                <button
                  onClick={() => onResolve(alert.id)}
                  className="shrink-0 btn-secondary text-xs px-2 py-1"
                >
                  Resolve
                </button>
              )}
              {alert.is_resolved && (
                <CheckCircle className="h-4 w-4 text-green-400 shrink-0" />
              )}
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
