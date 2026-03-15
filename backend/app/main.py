"""CaneIQ FastAPI application factory."""
from __future__ import annotations

import time
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import structlog
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import settings
from app.models.database import AsyncSessionLocal, GradingSession, init_db
from app.utils.logger import configure_logging

configure_logging()
logger = structlog.get_logger(__name__)

_START_TIME = time.time()


@asynccontextmanager
async def lifespan(app: FastAPI):
    # 1. Create DB tables
    await init_db()
    logger.info("Database tables created/verified")

    # 2. Load ML ensemble
    from app.ml.ensemble import CaneIQEnsemble
    model_dir = Path(settings.model_path)
    if not model_dir.is_absolute():
        # Try resolving relative to backend/ directory first (handles "../ml_research/...")
        model_dir_candidate = (Path(__file__).parent.parent / settings.model_path).resolve()
        if (model_dir_candidate / "ensemble_meta.pkl").exists():
            model_dir = model_dir_candidate
        else:
            # Fallback: resolve relative to project root
            clean = settings.model_path.lstrip("./").lstrip("../")
            model_dir = (Path(__file__).parent.parent.parent / clean).resolve()

    ensemble = CaneIQEnsemble()
    ensemble.load_or_train(path=model_dir, n_samples=6000)
    app.state.ensemble = ensemble
    logger.info("Ensemble loaded version=%s", ensemble.version)

    # 3. SHAP explainer
    from app.ml.explainer import CaneIQExplainer
    app.state.explainer = CaneIQExplainer(ensemble)
    logger.info("SHAP explainer initialised")

    # 4. Drift detector
    from app.ml.drift_detector import DriftDetector
    app.state.drift_detector = DriftDetector()
    app.state.prediction_count = 0
    logger.info("Drift detector initialised")

    # 5. Seed demo data if DB is empty
    async with AsyncSessionLocal() as db:
        from sqlalchemy import func, select
        result = await db.execute(select(func.count()).select_from(GradingSession))
        count  = result.scalar_one()
    if count == 0:
        try:
            import sys as _sys
            _scripts_path = str(Path(__file__).parent.parent.parent / "scripts")
            if _scripts_path not in _sys.path:
                _sys.path.insert(0, _scripts_path)
            # also try project root
            _root_path = str(Path(__file__).parent.parent.parent)
            if _root_path not in _sys.path:
                _sys.path.insert(0, _root_path)
            from scripts.seed_db import seed_demo_data
            await seed_demo_data(app.state)
            logger.info("Demo data seeded successfully")
        except Exception as exc:
            logger.warning("Demo seed skipped", error=str(exc))

    logger.info("CaneIQ API ready, model loaded", environment=settings.environment)
    yield
    logger.info("CaneIQ API shutting down")


app = FastAPI(
    title="CaneIQ API — Intelligent Cane Grading Platform",
    version="1.0.0",
    description=(
        "Real-time AI-powered sugarcane Pol% prediction with SHAP explainability, "
        "drift detection, and ROI analytics for industrial sugar mills."
    ),
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.get_cors_origins_list(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Request-ID", "X-Inference-Latency-MS", "X-Model-Version", "X-Confidence"],
)


# Request logging + X-Request-ID header
@app.middleware("http")
async def request_logging_middleware(request: Request, call_next: Any) -> Any:
    request_id = request.headers.get("X-Request-ID", str(uuid.uuid4()))
    request.state.request_id = request_id
    t0 = time.perf_counter()
    response = await call_next(request)
    latency_ms = (time.perf_counter() - t0) * 1000
    response.headers["X-Request-ID"] = request_id
    logger.info(
        "http_request",
        method=request.method,
        path=request.url.path,
        status=response.status_code,
        latency_ms=round(latency_ms, 1),
        request_id=request_id,
    )
    return response


@app.exception_handler(422)
async def validation_exception_handler(request: Request, exc: Any) -> JSONResponse:
    request_id = getattr(request.state, "request_id", str(uuid.uuid4()))
    return JSONResponse(
        status_code=422,
        content={
            "error":      "validation_error",
            "message":    str(exc),
            "request_id": request_id,
            "timestamp":  datetime.now(timezone.utc).isoformat(),
        },
    )


@app.exception_handler(500)
async def internal_exception_handler(request: Request, exc: Any) -> JSONResponse:
    import traceback
    request_id = getattr(request.state, "request_id", str(uuid.uuid4()))
    logger.error(
        "unhandled_exception",
        error=str(exc),
        exc_type=type(exc).__name__,
        stack_trace=traceback.format_exc(),
        request_id=request_id,
        path=request.url.path,
    )
    return JSONResponse(
        status_code=500,
        content={
            "error":      "internal_error",
            "message":    "An error occurred",
            "request_id": request_id,
            "timestamp":  datetime.now(timezone.utc).isoformat(),
        },
    )


# Routers
from app.routers import grading, analytics, roi, alerts, health, demo  # noqa: E402

app.include_router(grading.router,   prefix="/api/v1/grading",   tags=["Grading"])
app.include_router(analytics.router, prefix="/api/v1/analytics", tags=["Analytics"])
app.include_router(roi.router,       prefix="/api/v1/roi",       tags=["ROI"])
app.include_router(alerts.router,    prefix="/api/v1/alerts",    tags=["Alerts"])
app.include_router(demo.router,      prefix="/api/v1/demo",      tags=["Demo"])
app.include_router(health.router,                                 tags=["Health"])
