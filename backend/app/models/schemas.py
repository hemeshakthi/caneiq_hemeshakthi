"""Pydantic v2 request/response schemas for CaneIQ API."""
import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field, field_validator, model_validator


# ── Enums / Constants ─────────────────────────────────────────────────────────
GRADE_CLASSES = ["A", "B", "C", "D", "R"]  # R = Rejected


# ── Sensor Input ──────────────────────────────────────────────────────────────
class SensorReading(BaseModel):
    """Raw sensor payload from edge device or manual entry."""

    truck_id: str = Field(..., min_length=1, max_length=64, examples=["TRK-001"])
    farmer_id: Optional[str] = Field(None, max_length=64)
    variety: Optional[str] = Field(None, max_length=128, examples=["Co-86032"])

    # Physical measurements
    brix: Optional[float] = Field(None, ge=0.0, le=35.0, description="Brix refractometry reading")
    moisture: Optional[float] = Field(None, ge=0.0, le=100.0, description="Moisture %")
    fiber_percentage: Optional[float] = Field(None, ge=0.0, le=25.0)
    weight_tonnes: Optional[float] = Field(None, ge=0.0, le=50.0)
    temperature: Optional[float] = Field(None, ge=-10.0, le=60.0, description="Ambient temp °C")

    # NIR spectral bands (900–1700 nm sampled at 128 points)
    nir_spectrum: Optional[List[float]] = Field(
        None, min_length=64, max_length=512, description="NIR absorbance values"
    )

    # Edge metadata
    edge_device_id: Optional[str] = Field(None, max_length=64)

    @field_validator("nir_spectrum")
    @classmethod
    def validate_nir_spectrum(cls, v: Optional[List[float]]) -> Optional[List[float]]:
        if v is not None:
            if any(x < 0 or x > 5.0 for x in v):
                raise ValueError("NIR absorbance values must be between 0 and 5.0")
        return v


# ── Grading Response ─────────────────────────────────────────────────────────
class SHAPExplanation(BaseModel):
    feature_names: List[str]
    shap_values: List[float]
    base_value: float
    predicted_value: float


class GradingResult(BaseModel):
    session_id: uuid.UUID
    truck_id: str
    pol_percentage: float = Field(..., description="Predicted Pol% (sucrose content)")
    grade: str = Field(..., description="Quality grade: A/B/C/D/R")
    confidence: float = Field(..., ge=0.0, le=1.0)
    confidence_band: str = Field(..., description="HIGH/MEDIUM/LOW based on threshold")
    shap_explanation: Optional[SHAPExplanation] = None
    processing_time_ms: float
    model_version: str
    recommendations: List[str] = Field(default_factory=list)
    alerts: List[str] = Field(default_factory=list)
    created_at: datetime

    model_config = {"from_attributes": True}


# ── Analytics ────────────────────────────────────────────────────────────────
class AnalyticsTrendPoint(BaseModel):
    timestamp: datetime
    avg_pol: float
    min_pol: float
    max_pol: float
    session_count: int
    grade_distribution: Dict[str, int]


class AnalyticsTrendResponse(BaseModel):
    period: str
    data_points: List[AnalyticsTrendPoint]
    overall_avg_pol: float
    total_sessions: int


class AnalyticsSummary(BaseModel):
    total_sessions: int
    avg_pol_percentage: float
    grade_distribution: Dict[str, int]
    avg_confidence: float
    drift_detected: bool
    top_varieties: List[Dict[str, Any]]


# ── ROI ──────────────────────────────────────────────────────────────────────
class ROIInput(BaseModel):
    daily_trucks: int = Field(..., ge=1, le=5000)
    avg_weight_tonnes: float = Field(..., ge=1.0, le=100.0)
    cane_price_per_tonne: float = Field(..., ge=0.0)
    manual_grading_cost_per_truck: float = Field(default=2.5, ge=0.0)
    baseline_pol_error: float = Field(
        default=0.45, ge=0.0, le=2.0,
        description="Typical manual titration error in Pol%"
    )
    days: int = Field(default=365, ge=1, le=3650)


class ROIResult(BaseModel):
    daily_trucks: int
    avg_weight_tonnes: float
    period_days: int
    ai_pol_mae: float
    baseline_pol_mae: float
    pol_accuracy_gain: float
    revenue_gain_total: float
    manual_grading_cost_saved: float
    total_roi: float
    roi_percentage: float
    payback_days: int
    annual_projected_gain: float


# ── Alerts ───────────────────────────────────────────────────────────────────
class AlertCreate(BaseModel):
    alert_type: str = Field(..., max_length=64)
    severity: str = Field(..., pattern="^(LOW|MEDIUM|HIGH|CRITICAL)$")
    title: str = Field(..., max_length=256)
    message: str
    grading_session_id: Optional[uuid.UUID] = None
    metadata_json: Optional[Dict[str, Any]] = None


class AlertResponse(BaseModel):
    id: uuid.UUID
    alert_type: str
    severity: str
    title: str
    message: str
    is_resolved: bool
    grading_session_id: Optional[uuid.UUID]
    created_at: datetime
    resolved_at: Optional[datetime]

    model_config = {"from_attributes": True}


class AlertList(BaseModel):
    total: int
    alerts: List[AlertResponse]


# ── Health ───────────────────────────────────────────────────────────────────
class HealthResponse(BaseModel):
    status: str
    version: str
    environment: str
    database: str
    redis: str
    model_loaded: bool
    uptime_seconds: float


# ── Pagination ───────────────────────────────────────────────────────────────
class PaginationParams(BaseModel):
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=20, ge=1, le=100)

    @property
    def offset(self) -> int:
        return (self.page - 1) * self.page_size
