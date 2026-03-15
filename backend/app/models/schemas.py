"""Pydantic v2 request/response schemas for CaneIQ API."""
from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


# ── Grading ───────────────────────────────────────────────────────────────────

class GradingRequest(BaseModel):
    model_config = {"json_schema_extra": {"example": {
        "truck_id": "TN38-4001",
        "truck_number": "TN 38 AB 4001",
        "variety_code": "CO-86032",
        "field_zone": "Zone-A",
        "harvest_age_days": 315,
        "truck_weight_tonnes": 28.5,
        "ambient_temp_c": 31.0,
    }}}

    truck_id:             str            = Field(...,  description="Unique truck identifier")
    truck_number:         Optional[str]  = Field(None, description="Vehicle registration number")
    variety_code:         Optional[str]  = Field(None, description="Sugarcane variety (e.g. CO-86032)")
    field_zone:           Optional[str]  = Field(None, description="Field zone (Zone-A to Zone-F)")
    harvest_age_days:     Optional[int]  = Field(None, ge=180, le=540, description="Days since planting")
    truck_weight_tonnes:  Optional[float]= Field(None, ge=1.0, le=60.0, description="Gross weight in tonnes")
    ambient_temp_c:       Optional[float]= Field(None, ge=5.0, le=55.0, description="Ambient temperature °C")


class SHAPItemSchema(BaseModel):
    feature_name:  str   = Field(..., description="Internal feature identifier")
    display_name:  str   = Field(..., description="Human-readable feature label")
    shap_value:    float = Field(..., description="SHAP contribution to Pol% prediction")
    feature_value: float = Field(..., description="Actual feature value for this reading")
    description:   str   = Field(..., description="Domain explanation of this feature")
    direction:     str   = Field(..., description="positive / negative / neutral")


class GradingResponse(BaseModel):
    model_config = {"json_schema_extra": {"example": {
        "session_id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
        "truck_id": "TN38-4001",
        "truck_number": "TN 38 AB 4001",
        "pol_pct": 17.42,
        "confidence": 0.91,
        "grade": "GRADE_A",
        "uncertainty_lower": 16.98,
        "uncertainty_upper": 17.86,
        "xgb_prediction": 17.38,
        "ridge_prediction": 17.51,
        "image_prediction": 17.22,
        "modality_weights": {"xgb": 0.71, "ridge": 0.18, "image": 0.11},
        "inference_latency_ms": 23.4,
        "natural_language_explanation": "Truck TN38-4001 graded GRADE_A at 17.42% Pol.",
        "grade_color": "#22c55e",
    }}}

    session_id:                   str             = Field(..., description="Unique session UUID")
    truck_id:                     str             = Field(..., description="Truck identifier")
    truck_number:                 str             = Field(..., description="Vehicle registration")
    pol_pct:                      float           = Field(..., description="Predicted Pol% sucrose content")
    confidence:                   float           = Field(..., ge=0.0, le=1.0, description="Model confidence 0–1")
    grade:                        str             = Field(..., description="PREMIUM / GRADE_A / GRADE_B / GRADE_C / SUBSTANDARD")
    grade_color:                  str             = Field(..., description="Hex colour for UI badge")
    uncertainty_lower:            float           = Field(..., description="95% CI lower bound")
    uncertainty_upper:            float           = Field(..., description="95% CI upper bound")
    xgb_prediction:               float           = Field(..., description="XGBoost base model prediction")
    ridge_prediction:             float           = Field(..., description="Ridge base model prediction")
    image_prediction:             float           = Field(..., description="Image base model prediction")
    modality_weights:             Dict[str, float]= Field(..., description="Meta-learner weights per modality")
    inference_latency_ms:         float           = Field(..., description="End-to-end inference time ms")
    natural_language_explanation: str             = Field(..., description="Plain-English explanation for mill manager")
    shap_data:                    List[SHAPItemSchema] = Field(default_factory=list, description="Top SHAP features")
    moisture_proxy:               float           = Field(..., description="Estimated moisture %")
    truck_weight_tonnes:          float           = Field(..., description="Truck weight tonnes")
    variety_code:                 str             = Field(..., description="Cane variety")
    field_zone:                   str             = Field(..., description="Source field zone")
    harvest_age_days:             int             = Field(..., description="Crop harvest age days")
    timestamp:                    str             = Field(..., description="ISO-8601 prediction timestamp")


# ── Analytics ─────────────────────────────────────────────────────────────────

class AnalyticsSummary(BaseModel):
    model_config = {"json_schema_extra": {"example": {
        "trucks_graded": 87, "avg_pol_pct": 16.8, "premium_count": 14,
        "grade_a_count": 22, "grade_b_count": 31, "grade_c_count": 15,
        "substandard_count": 5, "total_weight_tonnes": 2418.5,
        "estimated_revenue_today": 6920000, "daily_target": 120,
    }}}

    trucks_graded:           int   = Field(..., description="Sessions processed today")
    avg_pol_pct:             float = Field(..., description="Average Pol% today")
    premium_count:           int   = Field(..., description="PREMIUM grade trucks today")
    grade_a_count:           int   = Field(..., description="GRADE_A trucks today")
    grade_b_count:           int   = Field(..., description="GRADE_B trucks today")
    grade_c_count:           int   = Field(..., description="GRADE_C trucks today")
    substandard_count:       int   = Field(..., description="SUBSTANDARD trucks today")
    total_weight_tonnes:     float = Field(..., description="Total cane weight processed today")
    estimated_revenue_today: float = Field(..., description="Estimated revenue today INR")
    daily_target:            int   = Field(..., description="Mill daily truck target")


class ChartDataPoint(BaseModel):
    grade:      str   = Field(..., description="Grade label")
    count:      int   = Field(..., description="Number of trucks")
    percentage: float = Field(..., description="Percentage of total")
    color:      str   = Field(..., description="Hex colour for chart")


class TimelinePoint(BaseModel):
    label:       str   = Field(..., description="Hour (HH:00) or date (YYYY-MM-DD)")
    avg_pol:     float = Field(..., description="Average Pol% in this period")
    truck_count: int   = Field(..., description="Number of trucks in this period")


class DriftReportOut(BaseModel):
    id:                  str            = Field(..., description="Report UUID")
    timestamp:           str            = Field(..., description="When drift check ran")
    overall_drift_score: float          = Field(..., description="Composite drift score")
    drift_detected:      bool           = Field(..., description="True if score > 0.10")
    severity:            str            = Field(..., description="none / warning / critical")
    affected_features:   List[str]      = Field(default_factory=list)
    recommended_action:  str            = Field(..., description="Recommended response")
    psi_scores:          Dict[str, float] = Field(default_factory=dict)


class SensorHealthOut(BaseModel):
    nir_health:     str       = Field(..., description="ok / degraded / stuck / saturated")
    camera_health:  str       = Field(..., description="ok / degraded")
    overall_status: str       = Field(..., description="ok / warning / critical")
    warnings:       List[str] = Field(default_factory=list)


class AlertOut(BaseModel):
    model_config = {"from_attributes": True}

    id:             str            = Field(..., description="Alert UUID")
    timestamp:      str            = Field(..., description="ISO-8601 timestamp")
    alert_type:     str            = Field(..., description="DRIFT / SENSOR / QUALITY / SYSTEM")
    severity:       str            = Field(..., description="INFO / WARNING / CRITICAL")
    message:        str            = Field(..., description="Alert message")
    truck_id:       Optional[str]  = Field(None, description="Associated truck (if applicable)")
    acknowledged:   bool           = Field(..., description="Whether alert has been acknowledged")
    acknowledged_by: Optional[str] = Field(None)
    acknowledged_at: Optional[str] = Field(None)


class AlertAcknowledgeRequest(BaseModel):
    acknowledged_by: str = Field(..., description="Name or ID of person acknowledging")


class ROIProjection(BaseModel):
    trucks:              int   = Field(..., description="Number of trucks in period")
    weight_tonnes:       float = Field(..., description="Total cane weight tonnes")
    avg_pol:             float = Field(..., description="Average Pol%")
    revenue_inr:         float = Field(..., description="Gross revenue INR")
    premium_count:       int   = Field(..., description="Premium grade trucks")
    savings_vs_manual:   float = Field(..., description="Savings vs flat-rate grading INR")


class CalibrationEventIn(BaseModel):
    model_config = {"protected_namespaces": ()}

    lab_pol_actual:      float = Field(..., ge=8.0, le=28.0, description="Lab titration Pol% result")
    model_pol_predicted: float = Field(..., ge=8.0, le=28.0, description="Model predicted Pol%")


class CalibrationEventOut(BaseModel):
    model_config = {"from_attributes": True, "protected_namespaces": ()}

    id:                      str   = Field(..., description="Calibration event UUID")
    timestamp:               str   = Field(..., description="ISO-8601 timestamp")
    lab_pol_actual:          float
    model_pol_predicted:     float
    error:                   float = Field(..., description="Signed error: model - lab")
    triggered_recalibration: bool


class MillSettingsIn(BaseModel):
    mill_name:             str            = Field(..., description="Mill name")
    mill_location:         str            = Field(..., description="Mill location")
    daily_capacity_tonnes: int            = Field(..., ge=100, le=50000)
    min_acceptable_pol:    float          = Field(..., ge=8.0, le=16.0)
    premium_threshold:     float          = Field(..., ge=16.0, le=26.0)
    grade_a_threshold:     float          = Field(..., ge=14.0, le=22.0)
    grade_b_threshold:     float          = Field(..., ge=12.0, le=20.0)
    grade_c_threshold:     float          = Field(..., ge=10.0, le=18.0)
    price_per_grade:       Dict[str, float] = Field(..., description="INR per tonne per grade")


class MillSettingsOut(MillSettingsIn):
    model_config = {"from_attributes": True}
    id:         int = Field(...)
    updated_at: str = Field(...)
