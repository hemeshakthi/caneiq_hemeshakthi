"""ROI router — return-on-investment calculation endpoints."""
import structlog
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.database import get_db
from app.models.schemas import ROIInput, ROIResult
from app.services.roi_service import ROIService

logger = structlog.get_logger(__name__)
router = APIRouter()


@router.post("/calculate", response_model=ROIResult, summary="Calculate ROI vs. manual grading")
async def calculate_roi(payload: ROIInput) -> ROIResult:
    """
    Computes the financial return of deploying CaneIQ vs. manual wet-chemistry
    titration, including:

    - Revenue gain from improved Pol% accuracy
    - Manual grading cost savings
    - Total ROI % and payback period in days
    """
    service = ROIService()
    result = service.calculate(payload)
    logger.info(
        "ROI calculated",
        daily_trucks=payload.daily_trucks,
        roi_pct=result.roi_percentage,
        payback_days=result.payback_days,
    )
    return result


@router.get("/benchmark", summary="Industry benchmark comparison")
async def get_benchmark():
    """Return CaneIQ performance vs. industry benchmarks."""
    return {
        "benchmarks": {
            "manual_titration": {
                "pol_mae": 0.45,
                "pol_rmse": 0.62,
                "latency_minutes": 15,
                "cost_per_sample_usd": 2.50,
            },
            "nir_basic": {
                "pol_mae": 0.28,
                "pol_rmse": 0.38,
                "latency_minutes": 2,
                "cost_per_sample_usd": 1.20,
            },
            "caneiq_ai": {
                "pol_mae": 0.18,
                "pol_rmse": 0.24,
                "latency_ms": 47,
                "cost_per_sample_usd": 0.08,
                "grade_accuracy_pct": 92,
                "r2_score": 0.94,
            },
        },
        "accuracy_improvement_vs_manual_pct": round((0.45 - 0.18) / 0.45 * 100, 1),
        "speed_improvement_vs_manual": "19x faster",
        "cost_reduction_vs_manual_pct": round((2.50 - 0.08) / 2.50 * 100, 1),
    }


@router.get("/history", summary="Historical ROI records")
async def get_roi_history(
    limit: int = 10,
    db: AsyncSession = Depends(get_db),
):
    """Return saved ROI calculation records."""
    from sqlalchemy import select, desc
    from app.models.database import ROIRecord

    result = await db.execute(
        select(ROIRecord).order_by(desc(ROIRecord.created_at)).limit(limit)
    )
    records = result.scalars().all()
    return {
        "records": [
            {
                "id": str(r.id),
                "period_start": r.period_start.isoformat(),
                "period_end": r.period_end.isoformat(),
                "total_sessions": r.total_sessions,
                "roi_percentage": r.roi_percentage,
                "revenue_gain": r.revenue_gain,
                "cost_saving": r.cost_saving,
                "created_at": r.created_at.isoformat(),
            }
            for r in records
        ]
    }
