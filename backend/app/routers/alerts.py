"""Alerts router — system alert management and drift-check trigger."""
from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

import structlog
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.database import Alert, DriftReport, GradingSession, get_db
from app.models.schemas import AlertAcknowledgeRequest, AlertOut, DriftReportOut

logger = structlog.get_logger(__name__)
router = APIRouter()


def _alert_to_out(a: Alert) -> AlertOut:
    return AlertOut(
        id             = str(a.id),
        timestamp      = a.timestamp.isoformat() if a.timestamp else "",
        alert_type     = a.alert_type,
        severity       = a.severity,
        message        = a.message,
        truck_id       = a.truck_id,
        acknowledged   = a.acknowledged,
        acknowledged_by= a.acknowledged_by,
        acknowledged_at= a.acknowledged_at.isoformat() if a.acknowledged_at else None,
    )


# ── GET / ─────────────────────────────────────────────────────────────────────
@router.get("/", response_model=list[AlertOut], summary="List alerts")
async def list_alerts(
    acknowledged: Optional[bool] = Query(default=None, description="Filter by acknowledged status"),
    severity:     Optional[str]  = Query(default=None),
    db: AsyncSession = Depends(get_db),
) -> list[AlertOut]:
    q = select(Alert).order_by(desc(Alert.timestamp))
    if acknowledged is not None:
        q = q.where(Alert.acknowledged == acknowledged)
    if severity:
        q = q.where(Alert.severity == severity)
    rows = (await db.execute(q)).scalars().all()
    return [_alert_to_out(a) for a in rows]


# ── POST /{id}/acknowledge ────────────────────────────────────────────────────
@router.post("/{alert_id}/acknowledge", response_model=AlertOut, summary="Acknowledge an alert")
async def acknowledge_alert(
    alert_id: str,
    body: AlertAcknowledgeRequest,
    db: AsyncSession = Depends(get_db),
) -> AlertOut:
    try:
        aid = uuid.UUID(alert_id)
    except ValueError:
        raise HTTPException(status_code=422, detail="Invalid alert_id UUID")

    alert = await db.get(Alert, aid)
    if alert is None:
        raise HTTPException(status_code=404, detail="Alert not found")

    alert.acknowledged    = True
    alert.acknowledged_at = datetime.now(timezone.utc)
    alert.acknowledged_by = body.acknowledged_by
    await db.flush()
    return _alert_to_out(alert)


# ── GET /history ──────────────────────────────────────────────────────────────
@router.get("/history", response_model=list[AlertOut], summary="Alert history for last N days")
async def alert_history(
    days: int = Query(default=7, ge=1, le=90),
    db: AsyncSession = Depends(get_db),
) -> list[AlertOut]:
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)
    q = (
        select(Alert)
        .where(Alert.timestamp >= cutoff)
        .order_by(desc(Alert.timestamp))
    )
    rows = (await db.execute(q)).scalars().all()
    return [_alert_to_out(a) for a in rows]


# ── POST /trigger-drift-check ─────────────────────────────────────────────────
@router.post("/trigger-drift-check", response_model=DriftReportOut, summary="Force drift detection run")
async def trigger_drift_check(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> DriftReportOut:
    """Run drift detection on the last 200 grading sessions."""
    import pandas as pd
    from app.ml.drift_detector import DriftDetector

    q = (
        select(GradingSession)
        .order_by(desc(GradingSession.timestamp))
        .limit(200)
    )
    rows = (await db.execute(q)).scalars().all()

    if len(rows) < 20:
        return DriftReportOut(
            id="none", timestamp=datetime.now(timezone.utc).isoformat(),
            overall_drift_score=0.0, drift_detected=False, severity="none",
            affected_features=[], recommended_action="Insufficient data for drift check (need ≥20 sessions)",
            psi_scores={},
        )

    # Build feature DataFrame from sessions
    records = []
    for r in rows:
        records.append({
            "pol_pct":              r.pol_pct,
            "moisture_proxy":       r.moisture_proxy or 72.0,
            "harvest_age_normalized": ((r.harvest_age_days or 310) - 310) / 60,
        })
    current_df  = pd.DataFrame(records[:100])
    baseline_df = pd.DataFrame(records[100:])

    detector = getattr(request.app.state, "drift_detector", DriftDetector())
    if len(baseline_df) >= 10:
        detector.set_reference_df(baseline_df)
    else:
        baseline_df = current_df

    try:
        report = detector.monitor_feature_drift(baseline_df, current_df)
    except Exception as exc:
        logger.warning("Drift detection failed", error=str(exc))
        return DriftReportOut(
            id="error", timestamp=datetime.now(timezone.utc).isoformat(),
            overall_drift_score=0.0, drift_detected=False, severity="none",
            affected_features=[], recommended_action=f"Drift check failed: {exc}",
            psi_scores={},
        )

    # Persist drift report
    drift_row = DriftReport(
        overall_drift_score = report.overall_drift_score,
        drift_detected      = report.drift_detected,
        psi_scores          = report.psi_scores,
        ks_results          = {k: {"statistic": v.statistic, "p_value": v.p_value, "drift_detected": v.drift_detected}
                               for k, v in {r.feature: r for r in report.ks_results}.items()},
        affected_features   = report.affected_features,
        severity            = report.severity,
        recommended_action  = report.recommended_action,
    )
    db.add(drift_row)

    # Create alert if drift detected
    if report.drift_detected:
        alert = Alert(
            alert_type = "DRIFT",
            severity   = "CRITICAL" if report.severity == "critical" else "WARNING",
            message    = f"Data drift detected (score={report.overall_drift_score:.3f}). "
                         f"Affected: {', '.join(report.affected_features)}. "
                         f"Action: {report.recommended_action}",
        )
        db.add(alert)
        logger.warning("Drift alert created", score=report.overall_drift_score, severity=report.severity)

    await db.flush()

    return DriftReportOut(
        id                  = str(drift_row.id),
        timestamp           = datetime.now(timezone.utc).isoformat(),
        overall_drift_score = report.overall_drift_score,
        drift_detected      = report.drift_detected,
        severity            = report.severity,
        affected_features   = report.affected_features,
        recommended_action  = report.recommended_action,
        psi_scores          = report.psi_scores,
    )
