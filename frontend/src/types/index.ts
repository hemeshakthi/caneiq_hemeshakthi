// ── Grade & Severity enums ────────────────────────────────────────────────────
export type Grade = 'PREMIUM' | 'GRADE_A' | 'GRADE_B' | 'GRADE_C' | 'SUBSTANDARD';
export type DriftSeverity = 'none' | 'warning' | 'critical';
export type AlertSeverity = 'info' | 'warning' | 'critical';

// ── Grade config ──────────────────────────────────────────────────────────────
export interface GradeConfig {
  label: string;
  color: string;
  bg: string;
  text: string;
  ring: string;
  polRange: string;
}

export const GRADE_CONFIG: Record<Grade, GradeConfig> = {
  PREMIUM:     { label: 'Premium',     color: '#A78BFA', bg: 'bg-violet-500/20', text: 'text-violet-300',  ring: 'ring-violet-500/30',  polRange: '≥17.0%' },
  GRADE_A:     { label: 'Grade A',     color: '#10B981', bg: 'bg-emerald-500/20',text: 'text-emerald-400', ring: 'ring-emerald-500/30', polRange: '15.5–17.0%' },
  GRADE_B:     { label: 'Grade B',     color: '#3B82F6', bg: 'bg-blue-500/20',   text: 'text-blue-400',   ring: 'ring-blue-500/30',    polRange: '13.5–15.5%' },
  GRADE_C:     { label: 'Grade C',     color: '#F59E0B', bg: 'bg-amber-500/20',  text: 'text-amber-400',  ring: 'ring-amber-500/30',   polRange: '11.0–13.5%' },
  SUBSTANDARD: { label: 'Substandard', color: '#EF4444', bg: 'bg-red-500/20',    text: 'text-red-400',    ring: 'ring-red-500/30',     polRange: '<11.0%' },
};

// ── Grading ───────────────────────────────────────────────────────────────────
export interface SHAPItem {
  feature_name: string;
  shap_value: number;
  feature_value: number;
  direction: 'positive' | 'negative';
}

export interface GradingResult {
  session_id: string;
  truck_id: string;
  pol_pct: number;
  grade: Grade;
  confidence: number;
  xgb_prediction: number;
  ridge_prediction: number;
  image_prediction: number | null;
  modality_weights: Record<string, number>;
  inference_latency_ms: number;
  natural_language_explanation: string;
  shap_data: SHAPItem[];
  moisture_proxy: number | null;
  truck_weight_tonnes: number | null;
  variety_code: string | null;
  field_zone: string | null;
  sensor_health_status: string;
  timestamp: string;
  // backward compat aliases
  pol_percentage?: number;
  confidence_band?: string;
  recommendations?: string[];
  alerts?: string[];
  processing_time_ms?: number;
  model_version?: string;
  created_at?: string;
}

export interface GradingSession {
  id: string;
  truck_id: string;
  pol_pct: number;
  grade: Grade;
  confidence: number;
  timestamp: string;
  truck_weight_tonnes?: number;
  variety_code?: string;
  // backward compat
  pol_percentage?: number;
  created_at?: string;
}

// ── Analytics ─────────────────────────────────────────────────────────────────
export interface AnalyticsSummary {
  trucks_graded: number;
  avg_pol_pct: number;
  premium_count: number;
  grade_a_count: number;
  grade_b_count: number;
  grade_c_count: number;
  substandard_count: number;
  total_weight_tonnes: number;
  estimated_revenue_today: number;
  daily_target: number;
  // backward compat aliases (Phase 1 scaffold names)
  total_sessions?: number;
  avg_pol_percentage?: number;
  avg_confidence?: number;
  drift_detected?: boolean;
  grade_distribution?: Record<string, number>;
  top_varieties?: Array<{ variety: string; count: number }>;
}

export interface ChartDataPoint {
  grade: string;
  count: number;
  percentage: number;
  color: string;
}

export interface TimelinePoint {
  label: string;
  avg_pol: number;
  truck_count: number;
}

export interface DriftReport {
  id: string;
  timestamp: string;
  overall_drift_score: number;
  drift_detected: boolean;
  severity: DriftSeverity;
  affected_features: string[];
  recommended_action: string;
  psi_scores: Record<string, number>;
}

export interface SensorHealth {
  nir_health: string;
  camera_health: string;
  overall_status: string;
  warnings: string[];
}

// ── ROI ───────────────────────────────────────────────────────────────────────
export interface ROIProjection {
  trucks: number;
  weight_tonnes: number;
  avg_pol: number;
  revenue_inr: number;
  premium_count: number;
  savings_vs_manual: number;
}

export interface ROIProjectionSet {
  daily: ROIProjection;
  weekly: ROIProjection;
  monthly: ROIProjection;
  seasonal: ROIProjection;
  season_note: string;
}

export interface ROIComparison {
  period_days: number;
  actual_grade_mix_revenue: number;
  hypothetical_flat_revenue: number;
  delta_inr: number;
  caneiq_value_added: number;
  grade_breakdown: Record<string, { count: number; weight_tonnes: number; revenue_inr: number }>;
  flat_rate_price_per_tonne: number;
  note: string;
}

// backward compat for old ROI types
export interface ROIInput {
  daily_trucks: number;
  avg_weight_tonnes: number;
  cane_price_per_tonne: number;
  manual_grading_cost_per_truck?: number;
  baseline_pol_error?: number;
  days?: number;
}

export interface ROIResult {
  daily_trucks: number;
  avg_weight_tonnes: number;
  period_days: number;
  ai_pol_mae: number;
  baseline_pol_mae: number;
  pol_accuracy_gain: number;
  revenue_gain_total: number;
  manual_grading_cost_saved: number;
  total_roi: number;
  roi_percentage: number;
  payback_days: number;
  annual_projected_gain: number;
}

// ── Alerts ────────────────────────────────────────────────────────────────────
export interface Alert {
  id: string;
  alert_type: string;
  severity: AlertSeverity;
  title: string;
  message: string;
  is_resolved: boolean;
  grading_session_id?: string;
  created_at: string;
  resolved_at?: string;
}

export interface AlertList {
  total: number;
  alerts: Alert[];
}

// ── Health ────────────────────────────────────────────────────────────────────
export interface HealthStatus {
  status: 'healthy' | 'degraded' | 'unhealthy';
  version: string;
  environment: string;
  database: string;
  redis: string;
  model_loaded: boolean;
  uptime_seconds: number;
}

// ── API ───────────────────────────────────────────────────────────────────────
export interface ApiError {
  detail: string;
  type?: string;
}

export interface PaginatedResponse<T> {
  total: number;
  page: number;
  page_size: number;
  items: T[];
}

// ── Sensor reading (for grading form) ────────────────────────────────────────
export interface SensorReading {
  truck_id: string;
  farmer_id?: string;
  variety?: string;
  brix?: number;
  moisture?: number;
  fiber_percentage?: number;
  weight_tonnes?: number;
  temperature?: number;
  nir_spectrum?: number[];
  edge_device_id?: string;
}

// ── ConfidenceBand (backward compat) ──────────────────────────────────────────
export type ConfidenceBand = 'HIGH' | 'MEDIUM' | 'LOW';

// ── Settings ──────────────────────────────────────────────────────────────────
export interface MillSettings {
  mill_name: string;
  location: string;
  daily_capacity_tonnes: number;
  contact_email: string;
  season_start: string;
  season_end: string;
}

// ── Calibration ───────────────────────────────────────────────────────────────
export interface CalibrationEvent {
  id: string;
  lab_pol: number;
  notes?: string;
  created_at: string;
}

// ── TrendDataPoint (backward compat — Phase 1 scaffold) ───────────────────────
export interface TrendDataPoint {
  timestamp: string;
  avg_pol: number;
  min_pol: number;
  max_pol: number;
  session_count: number;
}
