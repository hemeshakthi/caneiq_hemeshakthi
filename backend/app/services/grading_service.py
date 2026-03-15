"""Grading service — core business logic for Pol% prediction pipeline."""
from __future__ import annotations

import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

import numpy as np
import structlog
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models.database import GradingSession
from app.models.schemas import GradingResult, SHAPExplanation, SensorReading

logger = structlog.get_logger(__name__)

CONFIDENCE_BANDS = {
    "HIGH": 0.85,
    "MEDIUM": 0.65,
    "LOW": 0.0,
}

# Variety name normalisation: API uses mixed-case, ML uses canonical uppercase form
_VARIETY_ALIASES: dict[str, str] = {
    "co-86032": "CO-86032",
    "co-0238":  "CO-0238",
    "co-99004": "CO-99004",
    "com-0265": "CoM-0265",
    "co-8014":  "CO-8014",
}


def _confidence_band(confidence: float) -> str:
    if confidence >= CONFIDENCE_BANDS["HIGH"]:
        return "HIGH"
    if confidence >= CONFIDENCE_BANDS["MEDIUM"]:
        return "MEDIUM"
    return "LOW"


def _normalize_variety(variety: Optional[str]) -> str:
    """Map API variety string to canonical ML variety code; default CO-86032."""
    if not variety:
        return "CO-86032"
    return _VARIETY_ALIASES.get(variety.lower(), "CO-86032")


def _sensor_to_cane_reading(payload: SensorReading):
    """
    Bridge SensorReading (API Pydantic model) → CaneReading (ML dataclass).

    Fields without a direct sensor equivalent receive domain-appropriate defaults:
      harvest_age_days — 310 d  (mid optimal-ripeness window 280–340 d)
      field_zone       — Zone-C (neutral zone, zero offset)
      image_embedding  — zeros (512,) when no camera present
      nir_spectrum_raw — zeros (64,) when NIR sensor absent
    """
    from app.ml.synthetic_data import CaneReading

    nir_raw = np.zeros(64, dtype=np.float32)
    if payload.nir_spectrum:
        arr = np.asarray(payload.nir_spectrum, dtype=np.float32)
        nir_raw = arr[:64] if len(arr) >= 64 else np.pad(arr, (0, 64 - len(arr)))

    return CaneReading(
        truck_id          = payload.truck_id,
        timestamp         = datetime.now(timezone.utc),
        image_embedding   = np.zeros(512, dtype=np.float32),
        nir_spectrum_raw  = nir_raw,
        moisture_proxy    = payload.moisture    if payload.moisture    is not None else 72.0,
        truck_weight_tonnes = payload.weight_tonnes if payload.weight_tonnes is not None else 25.0,
        variety_code      = _normalize_variety(payload.variety),
        harvest_age_days  = 310,
        field_zone        = "Zone-C",
        ambient_temp_c    = payload.temperature if payload.temperature is not None else 30.0,
        pol_pct_actual    = 0.0,   # unknown at inference time
        is_drift_sample   = False,
    )


class GradingService:
    """
    Orchestrates:
      1. Bridge SensorReading → CaneReading
      2. CaneIQEnsemble inference  (Pol%, confidence, grade, uncertainty)
      3. SHAP explanation via CaneIQExplainer
      4. Alert generation for low confidence
      5. Database persistence
    """

    def __init__(self, model=None):
        self._ensemble = model

    def _get_ensemble(self):
        if self._ensemble is not None:
            return self._ensemble
        from app.ml.ensemble import CaneIQEnsemble
        ens = CaneIQEnsemble()
        model_dir = Path(settings.model_path)
        ens.load_or_train(path=model_dir, n_samples=6000)
        self._ensemble = ens
        return ens

    async def grade(self, payload: SensorReading, db: AsyncSession) -> GradingResult:
        start = time.perf_counter()

        # 1. Convert API payload → ML reading
        reading = _sensor_to_cane_reading(payload)

        # 2. Ensemble inference → PolPrediction
        ensemble = self._get_ensemble()
        prediction = ensemble.predict(reading)

        pol        = prediction.pol_pct
        confidence = prediction.confidence
        grade      = prediction.grade

        # 3. SHAP explanation → SHAPExplanation schema
        shap_schema: Optional[SHAPExplanation] = None
        recommendations: list[str] = []
        try:
            from app.ml.explainer import CaneIQExplainer
            explainer = CaneIQExplainer(ensemble)
            result    = explainer.explain(reading, prediction)
            shap_schema = SHAPExplanation(
                feature_names  = [item.feature_name for item in result.waterfall_items],
                shap_values    = [item.shap_value   for item in result.waterfall_items],
                base_value     = result.base_value,
                predicted_value= round(pol, 4),
            )
            if result.template_explanation:
                recommendations.append(result.template_explanation)
        except Exception as exc:
            logger.warning("SHAP explanation skipped", error=str(exc))

        elapsed_ms = (time.perf_counter() - start) * 1000

        # 4. Confidence alert
        alerts: list[str] = []
        band = _confidence_band(confidence)
        if confidence < settings.confidence_threshold:
            alerts.append(
                f"Low confidence ({confidence:.0%}) — sensor calibration check recommended."
            )

        # 5. Persist to DB
        session_id = uuid.uuid4()
        session = GradingSession(
            id                  = session_id,
            truck_id            = payload.truck_id,
            farmer_id           = payload.farmer_id,
            variety             = payload.variety,
            brix                = payload.brix,
            pol_percentage      = pol,
            moisture            = payload.moisture,
            fiber_percentage    = payload.fiber_percentage,
            weight_tonnes       = payload.weight_tonnes,
            temperature         = payload.temperature,
            nir_spectrum        = {"values": payload.nir_spectrum} if payload.nir_spectrum else None,
            grade               = grade,
            confidence          = confidence,
            shap_values         = shap_schema.model_dump() if shap_schema else None,
            model_version       = ensemble.version,
            processing_time_ms  = round(elapsed_ms, 2),
            edge_device_id      = payload.edge_device_id,
        )
        db.add(session)
        await db.flush()

        return GradingResult(
            session_id       = session_id,
            truck_id         = payload.truck_id,
            pol_percentage   = pol,
            grade            = grade,
            confidence       = confidence,
            confidence_band  = band,
            shap_explanation = shap_schema,
            processing_time_ms = round(elapsed_ms, 2),
            model_version    = ensemble.version,
            recommendations  = recommendations,
            alerts           = alerts,
            created_at       = datetime.now(timezone.utc),
        )
