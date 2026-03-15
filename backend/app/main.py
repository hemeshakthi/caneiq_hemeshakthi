"""CaneIQ FastAPI application — startup, middleware, routing."""
import time
from contextlib import asynccontextmanager
from typing import AsyncGenerator

import structlog
from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from prometheus_client import Counter, Histogram, generate_latest, CONTENT_TYPE_LATEST
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address

from app.config import settings
from app.routers import grading, analytics, roi, alerts, health
from app.utils.logger import configure_logging

# ── Logging ─────────────────────────────────────────────────────────────────
configure_logging(settings.log_level)
logger = structlog.get_logger(__name__)

# ── Prometheus Metrics ───────────────────────────────────────────────────────
REQUEST_COUNT = Counter(
    "caneiq_http_requests_total",
    "Total HTTP requests",
    ["method", "endpoint", "status_code"],
)
REQUEST_LATENCY = Histogram(
    "caneiq_http_request_duration_seconds",
    "HTTP request latency",
    ["method", "endpoint"],
)
GRADING_PREDICTIONS = Counter(
    "caneiq_grading_predictions_total",
    "Total grading predictions made",
    ["grade", "confidence_band"],
)

# ── Rate Limiter ─────────────────────────────────────────────────────────────
limiter = Limiter(key_func=get_remote_address)


# ── Lifespan ─────────────────────────────────────────────────────────────────
@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    """Application startup and shutdown events."""
    logger.info(
        "Starting CaneIQ backend",
        version=settings.app_version,
        environment=settings.environment,
    )

    # Load ML model on startup
    try:
        from app.ml.ensemble import EnsembleModel
        app.state.model = EnsembleModel()
        app.state.model.load_or_train()
        logger.info("ML ensemble model loaded successfully")
    except Exception as exc:
        logger.warning("ML model not loaded — will use lazy loading", error=str(exc))
        app.state.model = None

    yield

    logger.info("Shutting down CaneIQ backend")


# ── Application ──────────────────────────────────────────────────────────────
def create_app() -> FastAPI:
    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description="Real-time AI sugarcane grading platform — Pol% estimation with ±0.18% accuracy",
        docs_url="/docs",
        redoc_url="/redoc",
        openapi_url="/openapi.json",
        lifespan=lifespan,
    )

    # ── Rate limiting ────────────────────────────────────────────────────────
    app.state.limiter = limiter
    app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

    # ── CORS ─────────────────────────────────────────────────────────────────
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.get_cors_origins_list(),
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # ── Gzip ─────────────────────────────────────────────────────────────────
    app.add_middleware(GZipMiddleware, minimum_size=1000)

    # ── Request Metrics Middleware ────────────────────────────────────────────
    @app.middleware("http")
    async def metrics_middleware(request: Request, call_next):
        start = time.perf_counter()
        response: Response = await call_next(request)
        duration = time.perf_counter() - start

        endpoint = request.url.path
        method = request.method
        status = str(response.status_code)

        REQUEST_COUNT.labels(method=method, endpoint=endpoint, status_code=status).inc()
        REQUEST_LATENCY.labels(method=method, endpoint=endpoint).observe(duration)

        response.headers["X-Process-Time"] = f"{duration:.4f}"
        return response

    # ── Prometheus Metrics Endpoint ───────────────────────────────────────────
    @app.get("/metrics", include_in_schema=False)
    async def prometheus_metrics():
        return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)

    # ── Routers ───────────────────────────────────────────────────────────────
    app.include_router(health.router, tags=["health"])
    app.include_router(grading.router, prefix="/api/v1/grading", tags=["grading"])
    app.include_router(analytics.router, prefix="/api/v1/analytics", tags=["analytics"])
    app.include_router(roi.router, prefix="/api/v1/roi", tags=["roi"])
    app.include_router(alerts.router, prefix="/api/v1/alerts", tags=["alerts"])

    # ── Global Exception Handler ──────────────────────────────────────────────
    @app.exception_handler(Exception)
    async def global_exception_handler(request: Request, exc: Exception):
        logger.error("Unhandled exception", path=request.url.path, error=str(exc))
        return JSONResponse(
            status_code=500,
            content={"detail": "Internal server error", "type": type(exc).__name__},
        )

    return app


app = create_app()
