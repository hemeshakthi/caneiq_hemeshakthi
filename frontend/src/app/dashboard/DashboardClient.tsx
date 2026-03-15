'use client';

import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';

import { analyticsApi, connectTruckStream } from '@/lib/api';
import { useCaneIQStore } from '@/store';
import { GRADE_CONFIG } from '@/types';
import type { GradingResult, DriftReport } from '@/types';

import KPIStrip       from '@/components/dashboard/KPIStrip';
import LiveGradePanel  from '@/components/dashboard/LiveGradePanel';
import TruckFeed       from '@/components/dashboard/TruckFeed';
import SHAPPanel       from '@/components/dashboard/SHAPPanel';
import GradeDonut      from '@/components/dashboard/GradeDonut';
import PolTimeline     from '@/components/dashboard/PolTimeline';
import DriftBanner     from '@/components/dashboard/DriftBanner';
import GradeBadge      from '@/components/ui/GradeBadge';

/* ── toast helper — dark card with grade badge ────────────────────────────────── */
function showGradeToast(p: GradingResult) {
  toast.custom(
    (t) => (
      <div
        className={`flex items-center gap-3 rounded-xl border border-gray-700 bg-gray-900 px-4 py-3 shadow-xl
          transition-all duration-300 ${t.visible ? 'animate-fade-in' : 'opacity-0'}`}
        style={{ minWidth: 260 }}
      >
        <GradeBadge grade={p.grade} size="md" />
        <div>
          <p className="text-xs font-semibold text-gray-200">{p.truck_id}</p>
          <p className="font-mono text-xs text-gray-400">
            {p.pol_pct.toFixed(2)}% Pol · {Math.round(p.confidence * 100)}% conf
          </p>
        </div>
        <div
          className="ml-auto h-7 w-7 flex items-center justify-center rounded-full text-xs font-bold"
          style={{
            background: `${GRADE_CONFIG[p.grade]?.color}20`,
            color: GRADE_CONFIG[p.grade]?.color,
          }}
        >
          {GRADE_CONFIG[p.grade]?.polRange?.split('%')[0]}
        </div>
      </div>
    ),
    { duration: 4000, position: 'top-right' }
  );
}

export default function DashboardClient() {
  const queryClient = useQueryClient();

  const activeTruck     = useCaneIQStore((s) => s.activeTruck);
  const setActiveTruck  = useCaneIQStore((s) => s.setActiveTruck);
  const setStreamConn   = useCaneIQStore((s) => s.setStreamConnected);

  const [predictions,    setPredictions]    = useState<GradingResult[]>([]);
  const [driftDismissed, setDriftDismissed] = useState(false);
  const esRef = useRef<EventSource | null>(null);

  /* ── TanStack queries ───────────────────────────────────────────────────────── */
  const { data: summary, isLoading: summaryLoading } = useQuery({
    queryKey: ['analytics'],
    queryFn: () => analyticsApi.getSummary(),
    refetchInterval: 10_000,
  });

  const { isLoading: distLoading } = useQuery({
    queryKey: ['gradeDistribution'],
    queryFn: () => analyticsApi.getGradeDistribution(),
    refetchInterval: 10_000,
  });

  const { data: polTimeline = [] } = useQuery({
    queryKey: ['polTimeline'],
    queryFn: () => analyticsApi.getPolTimeline(),
    refetchInterval: 10_000,
  });

  const { data: drift } = useQuery({
    queryKey: ['driftStatus'],
    queryFn: () => analyticsApi.getDriftStatus(),
    refetchInterval: 30_000,
  });

  /* ── SSE stream ─────────────────────────────────────────────────────────────── */
  useEffect(() => {
    let retryTimer: ReturnType<typeof setTimeout>;

    function connect() {
      const es = connectTruckStream(
        (data: GradingResult) => {
          setPredictions((prev) => [data, ...prev].slice(0, 15));
          setStreamConn(true);
          showGradeToast(data);
          // Refresh analytics cache after each event
          queryClient.invalidateQueries({ queryKey: ['analytics'] });
          queryClient.invalidateQueries({ queryKey: ['gradeDistribution'] });
        },
        () => {
          setStreamConn(false);
          es.close();
          retryTimer = setTimeout(connect, 3_000);
        }
      );
      esRef.current = es;
    }

    connect();

    return () => {
      esRef.current?.close();
      clearTimeout(retryTimer);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ── Latest from stream = live gauge ───────────────────────────────────────── */
  const latestFromStream = predictions[0] ?? null;
  const livePrediction   = activeTruck ?? latestFromStream;

  /* ── Drift banner visibility ────────────────────────────────────────────────── */
  const showDrift = !driftDismissed && (drift as DriftReport | undefined)?.drift_detected === true;

  return (
    <div className="space-y-5 pb-20">

      {/* Row 1 — KPI strip */}
      <KPIStrip summary={summary ?? null} isLoading={summaryLoading} />

      {/* Row 2 — Gauge (60%) + Donut (40%) */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        <div className="lg:col-span-3">
          <LiveGradePanel prediction={livePrediction} />
        </div>
        <div className="lg:col-span-2">
          <GradeDonut summary={summary ?? null} isLoading={distLoading} />
        </div>
      </div>

      {/* Row 3 — Truck feed (65%) + Timeline (35%) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2">
          <TruckFeed
            predictions={predictions}
            onSelectTruck={(p) => setActiveTruck(p)}
          />
        </div>
        <div className="lg:col-span-1">
          <PolTimeline data={polTimeline} />
        </div>
      </div>

      {/* Drift banner — fixed bottom */}
      <DriftBanner
        drift={showDrift ? (drift as DriftReport) : null}
        onDismiss={() => setDriftDismissed(true)}
      />

      {/* SHAP slide-over — fixed right */}
      <SHAPPanel
        prediction={activeTruck}
        onClose={() => setActiveTruck(null)}
      />
    </div>
  );
}
