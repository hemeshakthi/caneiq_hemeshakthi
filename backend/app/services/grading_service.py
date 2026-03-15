"""Grading service — core business logic for Pol% prediction pipeline."""
from __future__ import annotations

import time
import uuid
from typing import Optional

import structlog
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.ml.feature_engineering import engineer_features
from app.models.database import GradingSession
from app.models.schemas import GradingResult, SensorReading

logger = structlog.get_logger(__name__)

CONFIDENCE_BANDS = {
    "HIGH": 0.85,
    "MEDIUM": 0.65,
    "LOW": 0.0,
}


def _confidence_band(confidence: float) -> str:
    if confidence >= CONFIDENCE_BANDS["HIGH"]:
        return "HIGH"
    if confidence >= CONFIDENCE_BANDS["MEDIUM"]:
        return "MEDIUM"
    return "LOW"


class GradingService:
    """
    Orchestrates:
      1. Feature engineering from raw sensor payload
      2. ML ensemble inference (Pol%, confidence, grade)
      3. SHAP explanation
      4. Drift detection
      5. Alert generation for anomalies
      6. Database persistence
    """

    def __init__(self, model=None):
        self._model = model

    def _get_model(self):
        if self._model is not None:
            return self._model
        # Lazy load
        from app.ml.ensemble import EnsembleModel
        m = EnsembleModel()
        m.load_or_train()
        self._model = m
        return m

    async def grade(self, payload: SensorReading, db: AsyncSession) -> GradingResult:
        start = time.perf_counter()

        # 1. Feature engineering
        raw = payload.model_dump()
        features = engineer_features(raw)

        # 2. ML inference
        model = self._get_model()
        pol, confidence, grade = model.predict(features)

        # 3. SHAP explanation
        shap_result = None
        recommendations: list[str] = []
        try:
            from app.ml.explainer import CaneIQExplainer
            explainer = CaneIQExplainer(model.model, model.feature_names)
            shap_result = explainer.explain(features, pol)
            recommendations = explainer.generate_recommendations(shap_result, pol, grade)
        except Exception as exc:
            logger.warning("SHAP explanation skipped", error=str(exc))

        # 4. Drift detection
        drift_alerts: list[str] = []
        try:
            from app.ml.drift_detector import get_drift_detector
            detector = get_drift_detector()
            detector.add_sample(features)
            summary = detector.check()
            if summary.overall_drifted:
                drift_alerts.append(
                    f"Data drift detected (severity={summary.severity}). Model retraining may be needed."
                )
        except Exception:
            pass

        elapsed_ms = (time.perf_counter() - start) * 1000

        # 5. Confidence band check
        band = _confidence_band(confidence)
        if confidence < settings.confidence_threshold:
            drift_alerts.append(
                f"Low confidence ({confidence:.0%}) — sensor calibration check recommended."
            )

        # 6. Persist to database
        session_id = uuid.uuid4()
        session = GradingSession(
            id=session_id,
            truck_id=payload.truck_id,
            farmer_id=payload.farmer_id,
            variety=payload.variety,
            brix=payload.brix,
            pol_percentage=pol,
            moisture=payload.moisture,
            fiber_percentage=payload.fiber_percentage,
            weight_tonnes=payload.weight_tonnes,
            temperature=payload.temperature,
            nir_spectrum={"values": payload.nir_spectrum} if payload.nir_spectrum else None,
            grade=grade,
            confidence=confidence,
            shap_values=shap_result,
            model_version=model.version,
            processing_time_ms=round(elapsed_ms, 2),
            edge_device_id=payload.edge_device_id,
        )
        db.add(session)
        await db.flush()

        from datetime import datetime
        return GradingResult(
            session_id=session_id,
            truck_id=payload.truck_id,
            pol_percentage=pol,
            grade=grade,
            confidence=confidence,
            confidence_band=band,
            shap_explanation=shap_result,
            processing_time_ms=round(elapsed_ms, 2),
            model_version=model.version,
            recommendations=recommendations,
            alerts=drift_alerts,
            created_at=datetime.utcnow(),
        )
