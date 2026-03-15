"""ROI router — revenue and savings projections."""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Any

import structlog
from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.database import GradingSession, get_db
from app.models.schemas import ROIProjection

logger = structlog.get_logger(__name__)
router = APIRouter()

# INR price per tonne per grade
_GRADE_PRICES: dict[str, float] = {
    "PREMIUM":     3200.0,
    "GRADE_A":     2950.0,
    "GRADE_B":     2700.0,
    "GRADE_C":     2400.0,
    "SUBSTANDARD": 1800.0,
}
_FLAT_RATE_PRICE        = 2700.0   # manual flat-rate benchmark
_DAILY_TRUCK_TARGET     = 120
_AVG_TRUCK_WEIGHT       = 25.0     # tonnes
_CRUSHING_SEASON_DAYS   = 182      # Oct–Apr


def _grade_revenue(grade: str, weight: float) -> float:
    return _GRADE_PRICES.get(grade, _FLAT_RATE_PRICE) * weight


def _flat_revenue(weight: float) -> float:
    return _FLAT_RATE_PRICE * weight


async def _fetch_today_rows(db: AsyncSession) -> list[GradingSession]:
    today   = date.today()
    t_start = datetime(today.year, today.month, today.day)
    t_end   = t_start + timedelta(days=1)
    q = select(GradingSession).where(
        GradingSession.timestamp >= t_start, GradingSession.timestamp < t_end
    )
    return (await db.execute(q)).scalars().all()


async def _fetch_recent_rows(db: AsyncSession, days: int) -> list[GradingSession]:
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)
    q = select(GradingSession).where(GradingSession.timestamp >= cutoff)
    return (await db.execute(q)).scalars().all()


def _build_projection(rows: list[GradingSession]) -> ROIProjection:
    if not rows:
        return ROIProjection(
            trucks=0, weight_tonnes=0.0, avg_pol=0.0,
            revenue_inr=0.0, premium_count=0, savings_vs_manual=0.0,
        )
    total_weight  = sum((r.truck_weight_tonnes or _AVG_TRUCK_WEIGHT) for r in rows)
    total_pol     = sum(r.pol_pct for r in rows)
    total_revenue = sum(_grade_revenue(r.grade, r.truck_weight_tonnes or _AVG_TRUCK_WEIGHT) for r in rows)
    flat_revenue  = sum(_flat_revenue(r.truck_weight_tonnes or _AVG_TRUCK_WEIGHT) for r in rows)
    premium_count = sum(1 for r in rows if r.grade == "PREMIUM")

    return ROIProjection(
        trucks            = len(rows),
        weight_tonnes     = round(total_weight, 1),
        avg_pol           = round(total_pol / len(rows), 3),
        revenue_inr       = round(total_revenue, 0),
        premium_count     = premium_count,
        savings_vs_manual = round(total_revenue - flat_revenue, 0),
    )


# ── GET /daily ────────────────────────────────────────────────────────────────
@router.get("/daily", response_model=ROIProjection, summary="Today's revenue and savings")
async def roi_daily(db: AsyncSession = Depends(get_db)) -> ROIProjection:
    rows = await _fetch_today_rows(db)
    return _build_projection(rows)


# ── GET /projection ───────────────────────────────────────────────────────────
@router.get("/projection", summary="Daily / weekly / monthly / seasonal revenue projections")
async def roi_projection(db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    today_rows   = await _fetch_today_rows(db)
    week_rows    = await _fetch_recent_rows(db, 7)
    month_rows   = await _fetch_recent_rows(db, 30)

    daily   = _build_projection(today_rows)
    weekly  = _build_projection(week_rows)
    monthly = _build_projection(month_rows)

    # Seasonal extrapolation from monthly average
    if monthly.trucks > 0:
        avg_daily_trucks = monthly.trucks / 30
        avg_daily_weight = monthly.weight_tonnes / 30
        avg_pol          = monthly.avg_pol
        # Estimate revenue per tonne using the monthly mix
        rev_per_tonne    = monthly.revenue_inr / monthly.weight_tonnes if monthly.weight_tonnes else _FLAT_RATE_PRICE
        seasonal_weight  = avg_daily_weight * _CRUSHING_SEASON_DAYS
        seasonal_rev     = seasonal_weight * rev_per_tonne
        seasonal_savings = monthly.savings_vs_manual / 30 * _CRUSHING_SEASON_DAYS
        seasonal = ROIProjection(
            trucks            = int(avg_daily_trucks * _CRUSHING_SEASON_DAYS),
            weight_tonnes     = round(seasonal_weight, 0),
            avg_pol           = avg_pol,
            revenue_inr       = round(seasonal_rev, 0),
            premium_count     = int(monthly.premium_count / 30 * _CRUSHING_SEASON_DAYS),
            savings_vs_manual = round(seasonal_savings, 0),
        )
    else:
        seasonal = ROIProjection(
            trucks=0, weight_tonnes=0.0, avg_pol=0.0,
            revenue_inr=0.0, premium_count=0, savings_vs_manual=0.0,
        )

    return {
        "daily":    daily.model_dump(),
        "weekly":   weekly.model_dump(),
        "monthly":  monthly.model_dump(),
        "seasonal": seasonal.model_dump(),
        "season_note": "October–April Indian crushing season (182 days)",
    }


# ── GET /comparison ───────────────────────────────────────────────────────────
@router.get("/comparison", summary="CaneIQ grade-based revenue vs hypothetical flat-rate")
async def roi_comparison(db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    week_rows = await _fetch_recent_rows(db, 7)

    actual_revenue   = sum(_grade_revenue(r.grade, r.truck_weight_tonnes or _AVG_TRUCK_WEIGHT) for r in week_rows)
    flat_revenue     = sum(_flat_revenue(r.truck_weight_tonnes or _AVG_TRUCK_WEIGHT) for r in week_rows)
    delta            = actual_revenue - flat_revenue

    grade_breakdown: dict[str, dict[str, Any]] = {}
    for r in week_rows:
        g = r.grade
        if g not in grade_breakdown:
            grade_breakdown[g] = {"count": 0, "weight_tonnes": 0.0, "revenue_inr": 0.0}
        w = r.truck_weight_tonnes or _AVG_TRUCK_WEIGHT
        grade_breakdown[g]["count"]         += 1
        grade_breakdown[g]["weight_tonnes"] += w
        grade_breakdown[g]["revenue_inr"]   += _grade_revenue(g, w)

    return {
        "period_days":               7,
        "actual_grade_mix_revenue":  round(actual_revenue, 0),
        "hypothetical_flat_revenue": round(flat_revenue, 0),
        "delta_inr":                 round(delta, 0),
        "caneiq_value_added":        round(delta, 0),
        "grade_breakdown":           grade_breakdown,
        "flat_rate_price_per_tonne": _FLAT_RATE_PRICE,
        "note": "Delta = value added by accurate AI grading vs treating all cane identically",
    }
