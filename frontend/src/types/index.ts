// ── Grading ──────────────────────────────────────────────────────────────────
export type Grade = 'A' | 'B' | 'C' | 'D' | 'R';
export type ConfidenceBand = 'HIGH' | 'MEDIUM' | 'LOW';
export type AlertSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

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

export interface SHAPExplanation {
  feature_names: string[];
  shap_values: number[];
  base_value: number;
  predicted_value: number;
}

export interface GradingResult {
  session_id: string;
  truck_id: string;
  pol_percentage: number;
  grade: Grade;
  confidence: number;
  confidence_band: ConfidenceBand;
  shap_explanation?: SHAPExplanation;
  processing_time_ms: number;
  model_version: string;
  recommendations: string[];
  alerts: string[];
  created_at: string;
}

export interface GradingSession {
  id: string;
  truck_id: string;
  pol_percentage: number;
  grade: Grade;
  confidence: number;
  created_at: string;
}

// ── Analytics ────────────────────────────────────────────────────────────────
export interface TrendDataPoint {
  timestamp: string;
  avg_pol: number;
  min_pol: number;
  max_pol: number;
  session_count: number;
}

export interface AnalyticsSummary {
  total_sessions: number;
  avg_pol_percentage: number;
  grade_distribution: Record<Grade, number>;
  avg_confidence: number;
  drift_detected: boolean;
  top_varieties: Array<{ variety: string; count: number }>;
}

// ── ROI ──────────────────────────────────────────────────────────────────────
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

// ── Alerts ───────────────────────────────────────────────────────────────────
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

// ── Health ───────────────────────────────────────────────────────────────────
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
