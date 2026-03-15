"""Demo utilities router — reset sessions, trigger drift for judging/demo."""
from __future__ import annotations

import random
import uuid
from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.database import Alert, DriftReport, GradingSession, get_db

router = APIRouter()

_VARIETIES = ["CO-86032", "CO-0238", "CoC-671", "CoG-93076", "CoA-92081"]
_ZONES     = ["Zone-A", "Zone-B", "Zone-C", "Zone-D"]

_GRADE_POL: dict[str, tuple[float, float]] = {
    "PREMIUM":     (18.5, 21.0),
    "GRADE_A":     (17.0, 18.5),
    "GRADE_B":     (15.5, 17.0),
    "GRADE_C":     (14.0, 15.5),
    "SUBSTANDARD": (11.0, 14.0),
}

# Weighted toward realistic mix
_GRADE_POOL = [
    "PREMIUM", "PREMIUM",
    "GRADE_A", "GRADE_A", "GRADE_A",
    "GRADE_B", "GRADE_B",
    "GRADE_C",
    "SUBSTANDARD",
]


def _make_session(idx: int) -> GradingSession:
    grade = random.choice(_GRADE_POOL)
    pol_lo, pol_hi = _GRADE_POL[grade]
    pol = round(random.uniform(pol_lo, pol_hi), 2)
    conf = round(random.uniform(0.76, 0.97), 3)
    xgb  = round(pol + random.uniform(-0.35, 0.35), 2)
    ridge = round(pol + random.uniform(-0.55, 0.55), 2)
    weight = round(random.uniform(14.0, 26.0), 1)
    latency = round(random.uniform(35.0, 72.0), 1)

    return GradingSession(
        id=uuid.uuid4(),
        truck_id=f"TRK-DEMO-{1000 + idx}",
        pol_pct=pol,
        confidence=conf,
        grade=grade,
        uncertainty_lower=round(pol - 0.18, 2),
        uncertainty_upper=round(pol + 0.18, 2),
        xgb_prediction=xgb,
        baseline_prediction=ridge,
        cnn_prediction=None,
        modality_weights={"xgb": 0.50, "ridge": 0.30, "cnn": 0.20},
        shap_values=[],
        natural_language_explanation=(
            f"Pol% of {pol:.2f}% — {grade.replace('_', ' ').title()} grade. "
            f"Confidence {conf * 100:.0f}%."
        ),
        inference_latency_ms=latency,
        truck_weight_tonnes=weight,
        variety_code=random.choice(_VARIETIES),
        field_zone=random.choice(_ZONES),
        sensor_health_status="OK",
    )


@router.post("/reset", summary="Reset demo data — clears today's sessions and reseeds 5 fresh ones")
async def reset_demo(db: AsyncSession = Depends(get_db)) -> dict:
    """
    1. Delete grading_sessions where timestamp ≥ today midnight
    2. Delete unacknowledged alerts
    3. Delete today's drift_reports
    4. Insert 5 fresh seeded sessions
    """
    today_start = datetime.combine(date.today(), datetime.min.time())

    await db.execute(
        delete(GradingSession).where(GradingSession.timestamp >= today_start)
    )
    await db.execute(
        delete(Alert).where(Alert.acknowledged == False)  # noqa: E712
    )
    await db.execute(
        delete(DriftReport).where(DriftReport.timestamp >= today_start)
    )
    await db.commit()

    for i in range(5):
        db.add(_make_session(i))
    await db.commit()

    return {"status": "reset", "sessions_created": 5}


@router.post("/trigger-drift", summary="Force a drift alert onto the dashboard")
async def trigger_drift(db: AsyncSession = Depends(get_db)) -> dict:
    """Creates a warning-level drift alert + drift report for demo purposes."""
    alert = Alert(
        id=uuid.uuid4(),
        alert_type="concept_drift",
        severity="warning",
        message=(
            "PSI drift detected on feature 'pol_pct' (PSI=0.22 > threshold 0.20). "
            "Consider model recalibration."
        ),
        acknowledged=False,
    )
    db.add(alert)

    drift = DriftReport(
        id=uuid.uuid4(),
        psi_scores={"pol_pct": 0.22, "brix": 0.08, "moisture": 0.05, "fiber_percentage": 0.03},
        overall_drift_score=0.22,
        drift_detected=True,
        affected_features=["pol_pct"],
        severity="warning",
        recommended_action="Review last 24h grade distribution. Recalibrate if drift persists.",
    )
    db.add(drift)
    await db.commit()

    return {"status": "drift_triggered", "alert_id": str(alert.id)}
