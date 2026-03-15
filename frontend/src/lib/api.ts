import axios, { AxiosError } from 'axios';
import type {
  Alert,
  AlertList,
  AnalyticsSummary,
  CalibrationEvent,
  ChartDataPoint,
  DriftReport,
  GradingResult,
  GradingSession,
  HealthStatus,
  MillSettings,
  ROIComparison,
  ROIInput,
  ROIProjection,
  ROIProjectionSet,
  ROIResult,
  SensorHealth,
  SensorReading,
  TimelinePoint,
} from '@/types';

const client = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000',
  timeout: 15_000,
  headers: { 'Content-Type': 'application/json' },
});

// ── Request interceptor — X-Request-ID + auth token ──────────────────────────
client.interceptors.request.use((config) => {
  config.headers['X-Request-ID'] = crypto.randomUUID();
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('caneiq_token');
    if (token) config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// ── Response interceptor — normalise errors ───────────────────────────────────
client.interceptors.response.use(
  (res) => res,
  (err: AxiosError) => {
    const detail = (err.response?.data as { detail?: string })?.detail ?? err.message;
    return Promise.reject(new Error(detail));
  }
);

// ── Grading API ───────────────────────────────────────────────────────────────
export const gradingApi = {
  /** Auto-generate a random truck grading (demo/simulation mode) */
  simulate: (): Promise<GradingResult> =>
    client.post<GradingResult>('/api/v1/grading/simulate').then((r) => r.data),

  /** Submit full sensor reading for prediction */
  predict: (payload: SensorReading): Promise<GradingResult> =>
    client.post<GradingResult>('/api/v1/grading/predict', payload).then((r) => r.data),

  listSessions: (page = 1, pageSize = 20, truckId?: string): Promise<{ sessions: GradingSession[]; page: number }> =>
    client
      .get('/api/v1/grading/sessions', { params: { page, page_size: pageSize, truck_id: truckId } })
      .then((r) => r.data),

  getSession: (id: string): Promise<GradingSession> =>
    client.get(`/api/v1/grading/sessions/${id}`).then((r) => r.data),
};

/** Alias used by TopBar "New Grading" button */
export const simulateTruckArrival = gradingApi.simulate;

// ── Analytics API ─────────────────────────────────────────────────────────────
export const analyticsApi = {
  /** Today's grading summary */
  getSummary: (_days?: number): Promise<AnalyticsSummary> =>
    client.get('/api/v1/analytics/summary').then((r) => r.data),

  getGradeDistribution: (_days?: number): Promise<ChartDataPoint[]> =>
    client.get('/api/v1/analytics/grade-distribution').then((r) => r.data),

  getPolTimeline: (): Promise<TimelinePoint[]> =>
    client.get('/api/v1/analytics/pol-timeline').then((r) => r.data),

  getDriftStatus: (): Promise<DriftReport> =>
    client.get('/api/v1/analytics/drift-status').then((r) => r.data),

  getSensorHealth: (): Promise<SensorHealth> =>
    client.get('/api/v1/analytics/sensor-health').then((r) => r.data),

  getSeasonalTrend: (): Promise<TimelinePoint[]> =>
    client.get('/api/v1/analytics/seasonal-trend').then((r) => r.data),

  /** backward compat alias for dashboard components */
  getTrends: (_period?: string, _days?: number) =>
    client.get('/api/v1/analytics/seasonal-trend').then((r) => r.data),

  getTopPerformers: (_days?: number, _limit?: number) =>
    Promise.resolve([]),
};

// ── ROI API ───────────────────────────────────────────────────────────────────
export const roiApi = {
  getDaily: (): Promise<ROIProjection> =>
    client.get('/api/v1/roi/daily').then((r) => r.data),

  getProjection: (): Promise<ROIProjectionSet> =>
    client.get('/api/v1/roi/projection').then((r) => r.data),

  getComparison: (): Promise<ROIComparison> =>
    client.get('/api/v1/roi/comparison').then((r) => r.data),

  /** backward compat: old calculate endpoint (Phase 1 scaffold) */
  calculate: (_payload: ROIInput): Promise<ROIResult> =>
    client.get('/api/v1/roi/projection').then((r) => {
      const p = r.data as ROIProjectionSet;
      return {
        daily_trucks: p.monthly.trucks / 30,
        avg_weight_tonnes: p.monthly.weight_tonnes / (p.monthly.trucks || 1),
        period_days: 30,
        ai_pol_mae: 0.18,
        baseline_pol_mae: 1.5,
        pol_accuracy_gain: 1.32,
        revenue_gain_total: p.monthly.savings_vs_manual,
        manual_grading_cost_saved: 0,
        total_roi: p.monthly.savings_vs_manual,
        roi_percentage: p.monthly.savings_vs_manual / (p.monthly.revenue_inr || 1) * 100,
        payback_days: 90,
        annual_projected_gain: p.seasonal.savings_vs_manual,
      } as ROIResult;
    }),

  getBenchmark: () => roiApi.getComparison(),
};

// ── Alerts API ────────────────────────────────────────────────────────────────
export const alertsApi = {
  list: (page = 1, pageSize = 20, severity?: string, isResolved?: boolean): Promise<AlertList> =>
    client
      .get('/api/v1/alerts/', { params: { page, page_size: pageSize, severity, is_resolved: isResolved } })
      .then((r) => r.data),

  resolve: (id: string): Promise<Alert> =>
    client.patch(`/api/v1/alerts/${id}/resolve`).then((r) => r.data),

  getStats: (): Promise<{ total: number; unresolved: number; critical: number }> =>
    client.get('/api/v1/alerts/').then((r) => {
      const data = r.data as AlertList;
      const unresolved = data.alerts.filter((a) => !a.is_resolved).length;
      const critical = data.alerts.filter((a) => a.severity === 'critical' && !a.is_resolved).length;
      return { total: data.total, unresolved, critical };
    }),
};

// ── Settings API ──────────────────────────────────────────────────────────────
export const settingsApi = {
  get: (): Promise<MillSettings> =>
    client.get('/api/v1/settings').then((r) => r.data),

  update: (payload: Partial<MillSettings>): Promise<MillSettings> =>
    client.put('/api/v1/settings', payload).then((r) => r.data),
};

// ── Calibration API ───────────────────────────────────────────────────────────
export const calibrationApi = {
  submit: (payload: { lab_pol: number; notes?: string }): Promise<CalibrationEvent> =>
    client.post('/api/v1/grading/calibrate', payload).then((r) => r.data),

  getHistory: (): Promise<CalibrationEvent[]> =>
    client.get('/api/v1/grading/calibration-history').then((r) => r.data),
};

// ── Health API ────────────────────────────────────────────────────────────────
export const healthApi = {
  check: (): Promise<HealthStatus> =>
    client.get<HealthStatus>('/health').then((r) => r.data),
};

// ── Demo API ──────────────────────────────────────────────────────────────────
export const demoApi = {
  reset: (): Promise<{ status: string; sessions_created: number }> =>
    client.post('/api/v1/demo/reset').then((r) => r.data),

  triggerDrift: (): Promise<{ status: string; alert_id: string }> =>
    client.post('/api/v1/demo/trigger-drift').then((r) => r.data),
};

// ── SSE truck stream ──────────────────────────────────────────────────────────
export function connectTruckStream(
  onMessage: (data: GradingResult) => void,
  onError?: (err: Event) => void,
): EventSource {
  const base = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
  const es = new EventSource(`${base}/api/v1/grading/simulate-stream`);

  es.onmessage = (e) => {
    try {
      onMessage(JSON.parse(e.data) as GradingResult);
    } catch {
      // ignore parse errors
    }
  };

  if (onError) es.onerror = onError;
  return es;
}

export default client;
