"""Grading router — Pol% prediction and grade assignment."""
import structlog
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.database import get_db
from app.models.schemas import GradingResult, SensorReading
from app.services.grading_service import GradingService
from app.utils.validators import validate_sensor_reading

logger = structlog.get_logger(__name__)
router = APIRouter()


def get_grading_service(request: Request) -> GradingService:
    model = getattr(request.app.state, "model", None)
    return GradingService(model=model)


@router.post(
    "/predict",
    response_model=GradingResult,
    status_code=status.HTTP_200_OK,
    summary="Predict Pol% and assign grade from sensor data",
    description=(
        "Submit raw sensor readings (NIR spectrum, Brix, moisture, etc.) "
        "and receive a Pol% prediction, quality grade, SHAP explanation, "
        "and actionable recommendations within ~50ms."
    ),
)
async def predict_grade(
    payload: SensorReading,
    db: AsyncSession = Depends(get_db),
    service: GradingService = Depends(get_grading_service),
) -> GradingResult:
    """
    Core grading endpoint.

    - Validates sensor payload
    - Runs ML ensemble inference
    - Computes SHAP explanation
    - Persists session to PostgreSQL
    - Raises drift alert if feature distribution has shifted
    """
    try:
        validate_sensor_reading(payload)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))

    try:
        result = await service.grade(payload=payload, db=db)
        logger.info(
            "Grading prediction complete",
            truck_id=payload.truck_id,
            pol=result.pol_percentage,
            grade=result.grade,
            confidence=result.confidence,
            latency_ms=result.processing_time_ms,
        )
        return result
    except Exception as exc:
        logger.error("Grading prediction failed", truck_id=payload.truck_id, error=str(exc))
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Grading inference failed. Please retry.",
        )


@router.get(
    "/sessions",
    summary="List recent grading sessions",
)
async def list_sessions(
    page: int = 1,
    page_size: int = 20,
    truck_id: str | None = None,
    db: AsyncSession = Depends(get_db),
):
    """Return paginated grading session history."""
    from sqlalchemy import select, desc
    from app.models.database import GradingSession

    query = select(GradingSession).order_by(desc(GradingSession.created_at))
    if truck_id:
        query = query.where(GradingSession.truck_id == truck_id)
    query = query.offset((page - 1) * page_size).limit(page_size)

    result = await db.execute(query)
    sessions = result.scalars().all()

    return {
        "page": page,
        "page_size": page_size,
        "sessions": [
            {
                "id": str(s.id),
                "truck_id": s.truck_id,
                "pol_percentage": s.pol_percentage,
                "grade": s.grade,
                "confidence": s.confidence,
                "created_at": s.created_at.isoformat(),
            }
            for s in sessions
        ],
    }


@router.get(
    "/sessions/{session_id}",
    summary="Get grading session detail",
)
async def get_session(
    session_id: str,
    db: AsyncSession = Depends(get_db),
):
    """Return full detail for a single grading session including SHAP values."""
    from sqlalchemy import select
    from app.models.database import GradingSession
    import uuid

    try:
        sid = uuid.UUID(session_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid session ID format")

    result = await db.execute(
        select(GradingSession).where(GradingSession.id == sid)
    )
    session = result.scalar_one_or_none()

    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    return {
        "id": str(session.id),
        "truck_id": session.truck_id,
        "farmer_id": session.farmer_id,
        "variety": session.variety,
        "brix": session.brix,
        "pol_percentage": session.pol_percentage,
        "moisture": session.moisture,
        "fiber_percentage": session.fiber_percentage,
        "weight_tonnes": session.weight_tonnes,
        "temperature": session.temperature,
        "grade": session.grade,
        "confidence": session.confidence,
        "shap_values": session.shap_values,
        "model_version": session.model_version,
        "processing_time_ms": session.processing_time_ms,
        "edge_device_id": session.edge_device_id,
        "created_at": session.created_at.isoformat(),
    }
