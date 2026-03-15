"""Alert service — programmatic alert creation from ML/system events."""
from __future__ import annotations

import structlog
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.database import Alert

logger = structlog.get_logger(__name__)

ALERT_TYPES = {
    "DRIFT_DETECTED": "Model data drift detected",
    "LOW_CONFIDENCE": "Low prediction confidence",
    "SENSOR_ANOMALY": "Sensor reading anomaly",
    "GRADE_REJECTION": "Cane grade rejection",
    "MODEL_DEGRADED": "Model performance degraded",
}


async def create_system_alert(
    db: AsyncSession,
    alert_type: str,
    severity: str,
    title: str,
    message: str,
    grading_session_id=None,
    metadata: dict | None = None,
) -> Alert:
    """Create and persist a system alert."""
    alert = Alert(
        alert_type=alert_type,
        severity=severity,
        title=title,
        message=message,
        grading_session_id=grading_session_id,
        metadata_json=metadata or {},
    )
    db.add(alert)
    await db.flush()
    logger.info(
        "System alert created",
        type=alert_type,
        severity=severity,
        id=str(alert.id),
    )
    return alert


async def maybe_alert_drift(
    db: AsyncSession,
    drift_summary,
    session_id=None,
) -> None:
    """Create alert if drift is detected."""
    if not drift_summary.overall_drifted:
        return

    drifted_feats = [r.feature for r in drift_summary.reports if r.is_drifted]
    await create_system_alert(
        db=db,
        alert_type="DRIFT_DETECTED",
        severity="HIGH" if drift_summary.severity == "ALERT" else "MEDIUM",
        title=f"Data drift detected in {len(drifted_feats)} feature(s)",
        message=(
            f"Distribution shift detected. Features: {', '.join(drifted_feats[:5])}. "
            f"PSI threshold exceeded. Model retraining recommended."
        ),
        grading_session_id=session_id,
        metadata={"drifted_features": drifted_feats, "severity": drift_summary.severity},
    )


async def maybe_alert_low_confidence(
    db: AsyncSession,
    confidence: float,
    threshold: float,
    session_id=None,
    truck_id: str = "",
) -> None:
    """Create alert if prediction confidence is below threshold."""
    if confidence >= threshold:
        return

    await create_system_alert(
        db=db,
        alert_type="LOW_CONFIDENCE",
        severity="MEDIUM",
        title=f"Low grading confidence for truck {truck_id}",
        message=(
            f"Prediction confidence {confidence:.0%} is below threshold {threshold:.0%}. "
            "Sensor calibration check or manual verification recommended."
        ),
        grading_session_id=session_id,
        metadata={"confidence": confidence, "threshold": threshold, "truck_id": truck_id},
    )
