"""Health check router — liveness and readiness probes."""
import time
from typing import Any

import structlog
from fastapi import APIRouter, Request

from app.config import settings

logger = structlog.get_logger(__name__)
router = APIRouter()

_START_TIME = time.time()


@router.get("/health", summary="Liveness + readiness check")
async def health_check(request: Request) -> dict[str, Any]:
    """
    Returns system health status including database, Redis, and ML model state.
    Used by Docker healthcheck and Kubernetes probes.
    """
    uptime = time.time() - _START_TIME

    # Check DB
    db_status = "unknown"
    try:
        from app.models.database import engine
        async with engine.connect() as conn:
            await conn.execute(__import__("sqlalchemy").text("SELECT 1"))
        db_status = "healthy"
    except Exception as exc:
        db_status = f"unhealthy: {exc}"
        logger.warning("Database health check failed", error=str(exc))

    # Check Redis
    redis_status = "unknown"
    try:
        import redis.asyncio as aioredis
        r = aioredis.from_url(settings.redis_url)
        await r.ping()
        await r.aclose()
        redis_status = "healthy"
    except Exception as exc:
        redis_status = f"unhealthy: {exc}"
        logger.warning("Redis health check failed", error=str(exc))

    model_loaded = hasattr(request.app.state, "model") and request.app.state.model is not None

    overall = "healthy" if db_status == "healthy" else "degraded"

    return {
        "status": overall,
        "version": settings.app_version,
        "environment": settings.environment,
        "database": db_status,
        "redis": redis_status,
        "model_loaded": model_loaded,
        "uptime_seconds": round(uptime, 2),
    }
