"""Analytics router — historical trends and statistics."""
from datetime import datetime, timedelta
from typing import Optional

import structlog
from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.database import GradingSession, get_db
from app.models.schemas import AnalyticsSummary

logger = structlog.get_logger(__name__)
router = APIRouter()


@router.get("/summary", response_model=AnalyticsSummary, summary="Overall analytics summary")
async def get_summary(
    days: int = Query(default=30, ge=1, le=365, description="Look-back window in days"),
    db: AsyncSession = Depends(get_db),
) -> AnalyticsSummary:
    """Return aggregate statistics over the specified look-back period."""
    since = datetime.utcnow() - timedelta(days=days)

    result = await db.execute(
        select(
            func.count(GradingSession.id).label("total"),
            func.avg(GradingSession.pol_percentage).label("avg_pol"),
            func.avg(GradingSession.confidence).label("avg_confidence"),
        ).where(GradingSession.created_at >= since)
    )
    row = result.one()

    # Grade distribution
    grade_result = await db.execute(
        select(GradingSession.grade, func.count(GradingSession.id))
        .where(GradingSession.created_at >= since)
        .group_by(GradingSession.grade)
    )
    grade_dist = {g: c for g, c in grade_result.all()}

    # Top varieties
    variety_result = await db.execute(
        select(GradingSession.variety, func.count(GradingSession.id).label("cnt"))
        .where(GradingSession.created_at >= since, GradingSession.variety.isnot(None))
        .group_by(GradingSession.variety)
        .order_by(func.count(GradingSession.id).desc())
        .limit(5)
    )
    top_varieties = [
        {"variety": v, "count": c} for v, c in variety_result.all()
    ]

    return AnalyticsSummary(
        total_sessions=row.total or 0,
        avg_pol_percentage=round(row.avg_pol or 0.0, 3),
        grade_distribution=grade_dist,
        avg_confidence=round(row.avg_confidence or 0.0, 3),
        drift_detected=False,  # Would be populated by drift_detector
        top_varieties=top_varieties,
    )


@router.get("/trends", summary="Pol% time-series trends")
async def get_trends(
    period: str = Query(default="daily", pattern="^(hourly|daily|weekly)$"),
    days: int = Query(default=30, ge=1, le=365),
    db: AsyncSession = Depends(get_db),
):
    """Return Pol% trends aggregated by hour/day/week."""
    since = datetime.utcnow() - timedelta(days=days)

    # Aggregate by day
    date_trunc = func.date_trunc("day", GradingSession.created_at)
    if period == "hourly":
        date_trunc = func.date_trunc("hour", GradingSession.created_at)
    elif period == "weekly":
        date_trunc = func.date_trunc("week", GradingSession.created_at)

    result = await db.execute(
        select(
            date_trunc.label("period"),
            func.avg(GradingSession.pol_percentage).label("avg_pol"),
            func.min(GradingSession.pol_percentage).label("min_pol"),
            func.max(GradingSession.pol_percentage).label("max_pol"),
            func.count(GradingSession.id).label("session_count"),
        )
        .where(GradingSession.created_at >= since)
        .group_by(date_trunc)
        .order_by(date_trunc)
    )

    rows = result.all()
    data_points = [
        {
            "timestamp": r.period.isoformat() if r.period else None,
            "avg_pol": round(r.avg_pol or 0.0, 3),
            "min_pol": round(r.min_pol or 0.0, 3),
            "max_pol": round(r.max_pol or 0.0, 3),
            "session_count": r.session_count,
        }
        for r in rows
    ]

    overall_avg = sum(dp["avg_pol"] for dp in data_points) / max(len(data_points), 1)

    return {
        "period": period,
        "days": days,
        "data_points": data_points,
        "overall_avg_pol": round(overall_avg, 3),
        "total_sessions": sum(dp["session_count"] for dp in data_points),
    }


@router.get("/grade-distribution", summary="Grade breakdown for a period")
async def get_grade_distribution(
    days: int = Query(default=7, ge=1, le=365),
    db: AsyncSession = Depends(get_db),
):
    """Percentage breakdown of grade classes over N days."""
    since = datetime.utcnow() - timedelta(days=days)

    result = await db.execute(
        select(GradingSession.grade, func.count(GradingSession.id).label("cnt"))
        .where(GradingSession.created_at >= since)
        .group_by(GradingSession.grade)
        .order_by(GradingSession.grade)
    )
    rows = result.all()
    total = sum(r.cnt for r in rows)

    return {
        "days": days,
        "total": total,
        "distribution": [
            {"grade": r.grade, "count": r.cnt, "percentage": round(r.cnt / max(total, 1) * 100, 1)}
            for r in rows
        ],
    }


@router.get("/top-performers", summary="Top farmers/trucks by Pol%")
async def get_top_performers(
    days: int = Query(default=30, ge=1, le=365),
    limit: int = Query(default=10, ge=1, le=50),
    db: AsyncSession = Depends(get_db),
):
    """Rank farmers by average Pol% in the look-back window."""
    since = datetime.utcnow() - timedelta(days=days)

    result = await db.execute(
        select(
            GradingSession.farmer_id,
            func.avg(GradingSession.pol_percentage).label("avg_pol"),
            func.count(GradingSession.id).label("sessions"),
        )
        .where(GradingSession.created_at >= since, GradingSession.farmer_id.isnot(None))
        .group_by(GradingSession.farmer_id)
        .order_by(func.avg(GradingSession.pol_percentage).desc())
        .limit(limit)
    )

    return {
        "days": days,
        "performers": [
            {"farmer_id": r.farmer_id, "avg_pol": round(r.avg_pol, 3), "sessions": r.sessions}
            for r in result.all()
        ],
    }
