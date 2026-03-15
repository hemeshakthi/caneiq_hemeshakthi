"""Health router — liveness, readiness, and Prometheus metrics."""
from __future__ import annotations

import time
from datetime import datetime, timezone
from typing import Any

import structlog
from fastapi import APIRouter, Request
from fastapi.responses import PlainTextResponse

from app.config import settings

logger = structlog.get_logger(__name__)
router = APIRouter()

_START_TIME = time.time()


# ── GET /health ───────────────────────────────────────────────────────────────
@router.get("/health", summary="Liveness probe")
async def health() -> dict[str, Any]:
    return {
        "status":    "ok",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "version":   settings.app_version,
    }


# ── GET /health/ready ─────────────────────────────────────────────────────────
@router.get("/health/ready", summary="Readiness probe — DB, model, Redis")
async def health_ready(request: Request) -> dict[str, Any]:
    checks: dict[str, str] = {}

    # DB check
    try:
        from app.models.database import engine
        async with engine.connect() as conn:
            await conn.execute(__import__("sqlalchemy").text("SELECT 1"))
        checks["db"] = "ok"
    except Exception as exc:
        checks["db"] = f"error: {exc}"

    # Model check
    checks["model"] = "ok" if getattr(request.app.state, "ensemble", None) is not None else "not loaded"

    # Redis check
    try:
        import redis.asyncio as aioredis
        r = aioredis.from_url(settings.redis_url, socket_connect_timeout=1)
        await r.ping()
        await r.aclose()
        checks["redis"] = "ok"
    except Exception as exc:
        checks["redis"] = f"error: {exc}"

    all_ok = all(v == "ok" for v in checks.values())
    return {
        "status": "ready" if all_ok else "not_ready",
        "checks": checks,
        "uptime_seconds": round(time.time() - _START_TIME, 1),
    }


# ── GET /health/metrics ───────────────────────────────────────────────────────
@router.get("/health/metrics", response_class=PlainTextResponse, summary="Prometheus metrics exposition")
async def metrics(request: Request) -> str:
    try:
        from prometheus_client import (
            CONTENT_TYPE_LATEST,
            Counter,
            Gauge,
            Histogram,
            generate_latest,
        )

        # Update gauges with live DB values
        try:
            from datetime import date
            from sqlalchemy import cast, func, select, Date
            from app.models.database import AsyncSessionLocal, Alert, GradingSession

            async with AsyncSessionLocal() as db:
                today = date.today()

                # Trucks graded today
                r1 = await db.execute(
                    select(func.count())
                    .select_from(GradingSession)
                    .where(cast(GradingSession.timestamp, Date) == today)
                )
                trucks_today = r1.scalar_one() or 0

                # Unacknowledged alerts
                r2 = await db.execute(
                    select(func.count())
                    .select_from(Alert)
                    .where(Alert.acknowledged.is_(False))
                )
                unack_alerts = r2.scalar_one() or 0

            # Update / create gauges
            trucks_gauge = Gauge("caneiq_trucks_graded_today", "Trucks graded today")
            trucks_gauge.set(trucks_today)

            alerts_gauge = Gauge("caneiq_unacknowledged_alerts", "Unacknowledged alerts")
            alerts_gauge.set(unack_alerts)

        except Exception:
            pass

        return generate_latest().decode("utf-8")

    except ImportError:
        return "# prometheus_client not available\n"
