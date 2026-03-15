"""Analytics router — dashboard aggregations, drift, sensor health."""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Any

import structlog
from fastapi import APIRouter, Depends, Request
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.database import DriftReport, GradingSession, get_db
from app.models.schemas import (
    AnalyticsSummary, ChartDataPoint, DriftReportOut,
    SensorHealthOut, TimelinePoint,
)

logger = structlog.get_logger(__name__)
router = APIRouter()

_GRADE_COLORS: dict[str, str] = {
    "PREMIUM":     "#f59e0b",
    "GRADE_A":     "#22c55e",
    "GRADE_B":     "#3b82f6",
    "GRADE_C":     "#f97316",
    "SUBSTANDARD": "#ef4444",
}
_BASE_PRICE_PER_TONNE = 2700.0


def _pol_recovery_factor(pol: float) -> float:
    return pol / 10.0


def _today_range() -> tuple[datetime, datetime]:
    """Return (start_of_today, start_of_tomorrow) in UTC — works for any DB."""
    today     = date.today()
    t_start   = datetime(today.year, today.month, today.day, 0, 0, 0)
    t_end     = t_start + timedelta(days=1)
    return t_start, t_end


# ── GET /summary ──────────────────────────────────────────────────────────────
@router.get("/summary", response_model=AnalyticsSummary, summary="Today's grading summary")
async def summary(db: AsyncSession = Depends(get_db)) -> AnalyticsSummary:
    t_start, t_end = _today_range()
    q = select(GradingSession).where(
        GradingSession.timestamp >= t_start,
        GradingSession.timestamp < t_end,
    )
    rows = (await db.execute(q)).scalars().all()

    if not rows:
        return AnalyticsSummary(
            trucks_graded=0, avg_pol_pct=0.0, premium_count=0,
            grade_a_count=0, grade_b_count=0, grade_c_count=0,
            substandard_count=0, total_weight_tonnes=0.0,
            estimated_revenue_today=0.0, daily_target=120,
        )

    grade_counts: dict[str, int] = {}
    total_pol = total_weight = total_rev = 0.0
    for r in rows:
        grade_counts[r.grade] = grade_counts.get(r.grade, 0) + 1
        total_pol    += r.pol_pct
        w             = r.truck_weight_tonnes or 25.0
        total_weight += w
        total_rev    += w * _BASE_PRICE_PER_TONNE * _pol_recovery_factor(r.pol_pct)

    n = len(rows)
    return AnalyticsSummary(
        trucks_graded           = n,
        avg_pol_pct             = round(total_pol / n, 3),
        premium_count           = grade_counts.get("PREMIUM", 0),
        grade_a_count           = grade_counts.get("GRADE_A", 0),
        grade_b_count           = grade_counts.get("GRADE_B", 0),
        grade_c_count           = grade_counts.get("GRADE_C", 0),
        substandard_count       = grade_counts.get("SUBSTANDARD", 0),
        total_weight_tonnes     = round(total_weight, 1),
        estimated_revenue_today = round(total_rev, 0),
        daily_target            = 120,
    )


# ── GET /grade-distribution ───────────────────────────────────────────────────
@router.get("/grade-distribution", response_model=list[ChartDataPoint], summary="Grade distribution for today")
async def grade_distribution(db: AsyncSession = Depends(get_db)) -> list[ChartDataPoint]:
    t_start, t_end = _today_range()
    q = (
        select(GradingSession.grade, func.count().label("cnt"))
        .where(GradingSession.timestamp >= t_start, GradingSession.timestamp < t_end)
        .group_by(GradingSession.grade)
    )
    rows  = (await db.execute(q)).all()
    total = sum(r.cnt for r in rows)
    return [
        ChartDataPoint(
            grade      = r.grade,
            count      = r.cnt,
            percentage = round(r.cnt / total * 100, 1) if total else 0.0,
            color      = _GRADE_COLORS.get(r.grade, "#6b7280"),
        )
        for r in rows
    ]


# ── GET /pol-timeline ─────────────────────────────────────────────────────────
@router.get("/pol-timeline", response_model=list[TimelinePoint], summary="Hourly Pol% timeline for today")
async def pol_timeline(db: AsyncSession = Depends(get_db)) -> list[TimelinePoint]:
    t_start, t_end = _today_range()
    # Use func.strftime for SQLite ('%H'), which also works in most DB via SQL layer
    hour_expr = func.strftime("%H", GradingSession.timestamp)
    q = (
        select(hour_expr.label("hour"), func.avg(GradingSession.pol_pct).label("avg_pol"), func.count().label("cnt"))
        .where(GradingSession.timestamp >= t_start, GradingSession.timestamp < t_end)
        .group_by(hour_expr)
        .order_by(hour_expr)
    )
    rows = (await db.execute(q)).all()
    return [
        TimelinePoint(
            label       = f"{r.hour}:00",
            avg_pol     = round(float(r.avg_pol), 3),
            truck_count = r.cnt,
        )
        for r in rows
    ]


# ── GET /drift-status ─────────────────────────────────────────────────────────
@router.get("/drift-status", response_model=DriftReportOut, summary="Latest drift detection status")
async def drift_status(db: AsyncSession = Depends(get_db)) -> DriftReportOut:
    q   = select(DriftReport).order_by(desc(DriftReport.timestamp)).limit(1)
    row = (await db.execute(q)).scalars().first()

    if row:
        return DriftReportOut(
            id                  = str(row.id),
            timestamp           = row.timestamp.isoformat(),
            overall_drift_score = row.overall_drift_score,
            drift_detected      = row.drift_detected,
            severity            = row.severity,
            affected_features   = row.affected_features or [],
            recommended_action  = row.recommended_action or "No action needed",
            psi_scores          = row.psi_scores or {},
        )

    return DriftReportOut(
        id="none", timestamp=datetime.now(timezone.utc).isoformat(),
        overall_drift_score=0.0, drift_detected=False, severity="none",
        affected_features=[], recommended_action="No drift reports yet — system nominal",
        psi_scores={},
    )


# ── GET /sensor-health ────────────────────────────────────────────────────────
@router.get("/sensor-health", response_model=SensorHealthOut, summary="Sensor health check")
async def sensor_health(db: AsyncSession = Depends(get_db)) -> SensorHealthOut:
    q    = select(GradingSession).order_by(desc(GradingSession.timestamp)).limit(20)
    rows = (await db.execute(q)).scalars().all()

    warnings: list[str] = []
    nir_health = camera_health = "ok"
    overall    = "ok"

    if len(rows) >= 5:
        statuses = [r.sensor_health_status or "OK" for r in rows]
        if statuses.count("NIR_STUCK") > 0:
            nir_health = "stuck"
            warnings.append("NIR sensor may be stuck — constant readings detected")
            overall = "critical"
        elif statuses.count("DEGRADED") > 2:
            nir_health = "degraded"
            warnings.append("NIR sensor showing degraded readings in recent sessions")
            overall = "warning"

    return SensorHealthOut(
        nir_health=nir_health, camera_health=camera_health,
        overall_status=overall, warnings=warnings,
    )


# ── GET /seasonal-trend ───────────────────────────────────────────────────────
@router.get("/seasonal-trend", response_model=list[TimelinePoint], summary="Last 30 days daily Pol% trend")
async def seasonal_trend(db: AsyncSession = Depends(get_db)) -> list[TimelinePoint]:
    # Use func.date() which returns "YYYY-MM-DD" string in SQLite and PostgreSQL
    day_expr = func.date(GradingSession.timestamp)
    q = (
        select(day_expr.label("day"), func.avg(GradingSession.pol_pct).label("avg_pol"), func.count().label("cnt"))
        .group_by(day_expr)
        .order_by(day_expr.desc())
        .limit(30)
    )
    rows = (await db.execute(q)).all()
    return [
        TimelinePoint(label=str(r.day), avg_pol=round(float(r.avg_pol), 3), truck_count=r.cnt)
        for r in reversed(rows)
    ]
