'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import { formatDistanceToNow } from 'date-fns';
import { alertsApi } from '@/lib/api';
import EmptyState from '@/components/ui/EmptyState';
import LoadingSkeleton from '@/components/ui/LoadingSkeleton';
import toast from 'react-hot-toast';
import {
  Bell,
  AlertTriangle,
  Info,
  CheckCircle2,
  ShieldAlert,
  Truck,
  X,
} from 'lucide-react';
import type { Alert } from '@/types';

// ── Config ─────────────────────────────────────────────────────────────────────

type FilterTab = 'all' | 'unacknowledged' | 'critical' | 'warning' | 'info';

const SEVERITY_CFG: Record<string, { stripe: string; bg: string; text: string; icon: React.ReactNode }> = {
  critical: {
    stripe: 'bg-red-500',
    bg: 'bg-red-500/10',
    text: 'text-red-400',
    icon: <ShieldAlert className="h-5 w-5" />,
  },
  warning: {
    stripe: 'bg-amber-400',
    bg: 'bg-amber-400/10',
    text: 'text-amber-400',
    icon: <AlertTriangle className="h-5 w-5" />,
  },
  info: {
    stripe: 'bg-sky-400',
    bg: 'bg-sky-400/10',
    text: 'text-sky-400',
    icon: <Info className="h-5 w-5" />,
  },
};

const fallback = SEVERITY_CFG.info;

// ── Alert card ─────────────────────────────────────────────────────────────────

function AlertCard({ alert, onAcknowledge }: { alert: Alert; onAcknowledge: (id: string) => void }) {
  const [expanded, setExpanded] = useState(false);
  const cfg = SEVERITY_CFG[alert.severity] ?? fallback;

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: alert.is_resolved ? 0.45 : 1, y: 0 }}
      exit={{ opacity: 0, height: 0, marginBottom: 0 }}
      transition={{ duration: 0.2 }}
      className="card overflow-hidden flex gap-0 p-0"
    >
      {/* Colored left stripe */}
      <div className={`w-1 shrink-0 ${cfg.stripe} rounded-l-xl`} />

      <div className="flex flex-1 flex-col gap-2 p-4">
        {/* Top row */}
        <div className="flex items-start gap-3">
          <span className={`mt-0.5 shrink-0 ${cfg.text}`}>{cfg.icon}</span>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`text-xs font-semibold uppercase tracking-wider px-2 py-0.5 rounded ${cfg.bg} ${cfg.text}`}>
                {alert.severity}
              </span>
              <span className="text-xs text-gray-500 font-mono">{alert.alert_type}</span>
              {alert.is_resolved && (
                <span className="text-xs font-semibold text-emerald-400 flex items-center gap-1">
                  <CheckCircle2 className="h-3 w-3" /> Acknowledged
                </span>
              )}
            </div>
            <p className="mt-1 text-sm font-semibold text-white">{alert.title}</p>
            <p className="text-xs text-gray-400 mt-0.5 line-clamp-2">{alert.message}</p>
          </div>

          <div className="flex items-center gap-2 shrink-0 ml-auto">
            {alert.grading_session_id && (
              <span className="hidden sm:flex items-center gap-1 text-xs text-gray-500 font-mono">
                <Truck className="h-3 w-3" />
                {alert.grading_session_id.slice(0, 8)}
              </span>
            )}
            <span className="text-xs text-gray-600">
              {formatDistanceToNow(new Date(alert.created_at), { addSuffix: true })}
            </span>
          </div>
        </div>

        {/* Expandable details */}
        <AnimatePresence>
          {expanded && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
            >
              <div className="mt-1 rounded-lg bg-[#0A0E1A] border border-white/5 p-3 text-xs font-mono text-gray-400 space-y-1">
                <div><span className="text-gray-600">id:</span> {alert.id}</div>
                {alert.grading_session_id && (
                  <div><span className="text-gray-600">session:</span> {alert.grading_session_id}</div>
                )}
                <div><span className="text-gray-600">created:</span> {new Date(alert.created_at).toISOString()}</div>
                {alert.resolved_at && (
                  <div><span className="text-gray-600">resolved:</span> {new Date(alert.resolved_at).toISOString()}</div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Action row */}
        <div className="flex items-center gap-2 mt-1">
          <button
            onClick={() => setExpanded((v) => !v)}
            className="text-xs text-gray-600 hover:text-gray-400 transition-colors"
          >
            {expanded ? 'Hide details' : 'Show details'}
          </button>

          {!alert.is_resolved && (
            <button
              onClick={() => onAcknowledge(alert.id)}
              className="ml-auto flex items-center gap-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-400 text-xs font-semibold px-3 py-1.5 transition-colors"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Acknowledge
            </button>
          )}
          {alert.is_resolved && (
            <span className="ml-auto flex items-center gap-1 text-xs text-emerald-400/60">
              <CheckCircle2 className="h-3.5 w-3.5" /> Done
            </span>
          )}
        </div>
      </div>
    </motion.div>
  );
}

// ── Main component ─────────────────────────────────────────────────────────────

export default function AlertsClient() {
  const [activeTab, setActiveTab] = useState<FilterTab>('all');
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['alerts'],
    queryFn: () => alertsApi.list(),
    refetchInterval: 15_000,
  });

  const ackMutation = useMutation({
    mutationFn: alertsApi.resolve,
    onSuccess: () => {
      toast.success('Alert acknowledged');
      qc.invalidateQueries({ queryKey: ['alerts'] });
    },
    onError: () => toast.error('Failed to acknowledge alert'),
  });

  const all = data?.alerts ?? [];
  const unacked = all.filter((a) => !a.is_resolved);
  const critical = all.filter((a) => a.severity === 'critical');
  const warning = all.filter((a) => a.severity === 'warning');
  const info = all.filter((a) => a.severity === 'info');

  const TABS: { id: FilterTab; label: string; alerts: Alert[]; dot?: string }[] = [
    { id: 'all',            label: 'All',             alerts: all,      dot: undefined },
    { id: 'unacknowledged', label: 'Unacknowledged',  alerts: unacked,  dot: 'bg-orange-400' },
    { id: 'critical',       label: 'Critical',        alerts: critical, dot: 'bg-red-500' },
    { id: 'warning',        label: 'Warning',         alerts: warning,  dot: 'bg-amber-400' },
    { id: 'info',           label: 'Info',            alerts: info,     dot: 'bg-sky-400' },
  ];

  const visibleAlerts = TABS.find((t) => t.id === activeTab)?.alerts ?? all;

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold text-white tracking-tight">Alerts</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            Drift detection · sensor anomalies · low-confidence flags
          </p>
        </div>

        {/* Summary pills */}
        <div className="flex items-center gap-2 flex-wrap justify-end">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-orange-400 bg-orange-400/10 border border-orange-400/20 rounded-full px-3 py-1">
            <Bell className="h-3.5 w-3.5" />
            {unacked.length} unacknowledged
          </span>
          {critical.length > 0 && (
            <span className="flex items-center gap-1.5 text-xs font-semibold text-red-400 bg-red-400/10 border border-red-400/20 rounded-full px-3 py-1">
              <ShieldAlert className="h-3.5 w-3.5" />
              {critical.length} critical
            </span>
          )}
          {warning.length > 0 && (
            <span className="flex items-center gap-1.5 text-xs font-semibold text-amber-400 bg-amber-400/10 border border-amber-400/20 rounded-full px-3 py-1">
              <AlertTriangle className="h-3.5 w-3.5" />
              {warning.length} warnings
            </span>
          )}
        </div>
      </div>

      {/* Filter tabs */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-white/5 border border-white/10 w-fit">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === tab.id
                ? 'bg-white/10 text-white'
                : 'text-gray-500 hover:text-gray-300'
            }`}
          >
            {tab.dot && <span className={`h-1.5 w-1.5 rounded-full ${tab.dot}`} />}
            {tab.label}
            <span className={`ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
              activeTab === tab.id ? 'bg-white/15 text-white' : 'bg-white/5 text-gray-600'
            }`}>
              {tab.alerts.length}
            </span>
          </button>
        ))}
      </div>

      {/* Alert list */}
      {isLoading ? (
        <div className="space-y-3">
          {[...Array(5)].map((_, i) => (
            <LoadingSkeleton key={i} height={88} className="rounded-xl" />
          ))}
        </div>
      ) : visibleAlerts.length === 0 ? (
        <EmptyState
          icon={
            <CheckCircle2 className="h-16 w-16 text-emerald-500" />
          }
          title="All clear"
          description={
            activeTab === 'all'
              ? 'No alerts recorded yet — the system is operating normally.'
              : `No ${activeTab} alerts right now.`
          }
        />
      ) : (
        <div className="space-y-3">
          {/* Dismiss-all button for unacknowledged tab */}
          {activeTab === 'unacknowledged' && unacked.length > 0 && (
            <div className="flex justify-end">
              <button
                onClick={() => unacked.forEach((a) => ackMutation.mutate(a.id))}
                className="flex items-center gap-1.5 text-xs text-gray-500 hover:text-gray-300 border border-white/10 rounded-lg px-3 py-1.5 transition-colors"
              >
                <X className="h-3.5 w-3.5" />
                Acknowledge all
              </button>
            </div>
          )}
          <AnimatePresence mode="popLayout">
            {visibleAlerts.map((alert) => (
              <AlertCard
                key={alert.id}
                alert={alert}
                onAcknowledge={(id) => ackMutation.mutate(id)}
              />
            ))}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
