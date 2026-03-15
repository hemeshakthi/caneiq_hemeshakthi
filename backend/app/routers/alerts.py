"""Alerts router — system alert management."""
import uuid

import structlog
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select, desc, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.database import Alert, get_db
from app.models.schemas import AlertCreate, AlertList, AlertResponse

logger = structlog.get_logger(__name__)
router = APIRouter()


@router.get("/", response_model=AlertList, summary="List all alerts")
async def list_alerts(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    severity: str | None = Query(default=None, pattern="^(LOW|MEDIUM|HIGH|CRITICAL)$"),
    is_resolved: bool | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
) -> AlertList:
    """Paginated, filterable alert log."""
    query = select(Alert).order_by(desc(Alert.created_at))

    if severity:
        query = query.where(Alert.severity == severity)
    if is_resolved is not None:
        query = query.where(Alert.is_resolved == is_resolved)

    count_result = await db.execute(select(func.count()).select_from(query.subquery()))
    total = count_result.scalar_one()

    query = query.offset((page - 1) * page_size).limit(page_size)
    result = await db.execute(query)
    alerts = result.scalars().all()

    return AlertList(total=total, alerts=alerts)


@router.post("/", response_model=AlertResponse, status_code=201, summary="Create alert")
async def create_alert(
    payload: AlertCreate,
    db: AsyncSession = Depends(get_db),
) -> AlertResponse:
    """Manually create an alert (typically called by ML services)."""
    alert = Alert(**payload.model_dump())
    db.add(alert)
    await db.flush()
    await db.refresh(alert)
    logger.info("Alert created", id=str(alert.id), severity=alert.severity, type=alert.alert_type)
    return alert


@router.patch("/{alert_id}/resolve", response_model=AlertResponse, summary="Resolve an alert")
async def resolve_alert(
    alert_id: str,
    db: AsyncSession = Depends(get_db),
) -> AlertResponse:
    """Mark an alert as resolved."""
    from datetime import datetime

    try:
        aid = uuid.UUID(alert_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid alert ID")

    result = await db.execute(select(Alert).where(Alert.id == aid))
    alert = result.scalar_one_or_none()

    if not alert:
        raise HTTPException(status_code=404, detail="Alert not found")

    if alert.is_resolved:
        raise HTTPException(status_code=409, detail="Alert already resolved")

    alert.is_resolved = True
    alert.resolved_at = datetime.utcnow()
    await db.flush()
    await db.refresh(alert)

    logger.info("Alert resolved", id=str(alert.id))
    return alert


@router.get("/stats", summary="Alert statistics")
async def get_alert_stats(db: AsyncSession = Depends(get_db)):
    """Return alert counts by severity and resolution status."""
    result = await db.execute(
        select(Alert.severity, Alert.is_resolved, func.count(Alert.id).label("cnt"))
        .group_by(Alert.severity, Alert.is_resolved)
    )
    rows = result.all()

    stats = {"total": 0, "unresolved": 0, "by_severity": {}}
    for severity, is_resolved, cnt in rows:
        stats["total"] += cnt
        if not is_resolved:
            stats["unresolved"] += cnt
        key = severity.lower()
        if key not in stats["by_severity"]:
            stats["by_severity"][key] = {"total": 0, "unresolved": 0}
        stats["by_severity"][key]["total"] += cnt
        if not is_resolved:
            stats["by_severity"][key]["unresolved"] += cnt

    return stats
