"""SQLAlchemy 2.0 async ORM models for CaneIQ."""
from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, AsyncGenerator, Optional

from sqlalchemy import (
    Boolean, DateTime, Float, ForeignKey, Integer,
    JSON, String, Text, Uuid, func,
)
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

from app.config import settings

# ── Engine & session factory ──────────────────────────────────────────────────
_is_sqlite = settings.database_url.startswith("sqlite")
_engine_kwargs: dict = {"echo": settings.debug}

if _is_sqlite:
    # NullPool: each session gets its own fresh connection — avoids StaticPool's
    # "session provisioning" concurrency error when multiple sessions are created
    # in quick succession within the same async task (e.g. batch endpoint).
    from sqlalchemy.pool import NullPool
    _engine_kwargs["poolclass"] = NullPool
    _engine_kwargs["connect_args"] = {"check_same_thread": False}
else:
    _engine_kwargs.update({"pool_size": 10, "max_overflow": 20, "pool_pre_ping": True})

engine = create_async_engine(settings.database_url, **_engine_kwargs)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autocommit=False,
    autoflush=False,
)


class Base(DeclarativeBase):
    pass


# ── Tables ────────────────────────────────────────────────────────────────────

class Truck(Base):
    __tablename__ = "trucks"

    truck_id:       Mapped[str]      = mapped_column(String(64),  primary_key=True)
    vehicle_number: Mapped[str]      = mapped_column(String(64),  nullable=False)
    driver_name:    Mapped[str]      = mapped_column(String(128), nullable=False)
    farm_id:        Mapped[str]      = mapped_column(String(64),  nullable=False)
    variety_code:   Mapped[str]      = mapped_column(String(64),  nullable=False, default="CO-86032")
    field_zone:     Mapped[str]      = mapped_column(String(32),  nullable=False, default="Zone-C")
    created_at:     Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    sessions: Mapped[list[GradingSession]] = relationship(
        "GradingSession", back_populates="truck_rel", lazy="select"
    )


class GradingSession(Base):
    __tablename__ = "grading_sessions"

    id:             Mapped[uuid.UUID]    = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    truck_id:       Mapped[Optional[str]] = mapped_column(String(64), ForeignKey("trucks.truck_id", ondelete="SET NULL"), nullable=True, index=True)
    timestamp:      Mapped[datetime]     = mapped_column(DateTime, server_default=func.now(), index=True)
    pol_pct:        Mapped[float]        = mapped_column(Float, nullable=False)
    confidence:     Mapped[float]        = mapped_column(Float, nullable=False)
    grade:          Mapped[str]          = mapped_column(String(32), nullable=False, index=True)
    uncertainty_lower:   Mapped[float]   = mapped_column(Float, nullable=False, default=0.0)
    uncertainty_upper:   Mapped[float]   = mapped_column(Float, nullable=False, default=0.0)
    cnn_prediction:      Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    xgb_prediction:      Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    baseline_prediction: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    modality_weights:    Mapped[Optional[Any]]   = mapped_column(JSON, nullable=True)
    shap_values:         Mapped[Optional[Any]]   = mapped_column(JSON, nullable=True)
    natural_language_explanation: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    inference_latency_ms:  Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    moisture_proxy:        Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    truck_weight_tonnes:   Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    variety_code:          Mapped[Optional[str]]   = mapped_column(String(64), nullable=True)
    field_zone:            Mapped[Optional[str]]   = mapped_column(String(32), nullable=True)
    harvest_age_days:      Mapped[Optional[int]]   = mapped_column(Integer, nullable=True)
    sensor_health_status:  Mapped[Optional[str]]   = mapped_column(String(32), nullable=True, default="OK")

    truck_rel: Mapped[Optional[Truck]] = relationship("Truck", back_populates="sessions")


class DriftReport(Base):
    __tablename__ = "drift_reports"

    id:                  Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    timestamp:           Mapped[datetime]  = mapped_column(DateTime, server_default=func.now())
    psi_scores:          Mapped[Optional[Any]] = mapped_column(JSON, nullable=True)
    ks_results:          Mapped[Optional[Any]] = mapped_column(JSON, nullable=True)
    overall_drift_score: Mapped[float]     = mapped_column(Float, nullable=False, default=0.0)
    drift_detected:      Mapped[bool]      = mapped_column(Boolean, nullable=False, default=False)
    affected_features:   Mapped[Optional[Any]] = mapped_column(JSON, nullable=True)
    severity:            Mapped[str]       = mapped_column(String(32), nullable=False, default="none")
    recommended_action:  Mapped[Optional[str]] = mapped_column(Text, nullable=True)


class Alert(Base):
    __tablename__ = "alerts"

    id:              Mapped[uuid.UUID]       = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    timestamp:       Mapped[datetime]        = mapped_column(DateTime, server_default=func.now())
    alert_type:      Mapped[str]             = mapped_column(String(64), nullable=False)
    severity:        Mapped[str]             = mapped_column(String(32), nullable=False)
    message:         Mapped[str]             = mapped_column(Text, nullable=False)
    truck_id:        Mapped[Optional[str]]   = mapped_column(String(64), nullable=True)
    acknowledged:    Mapped[bool]            = mapped_column(Boolean, nullable=False, default=False, index=True)
    acknowledged_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    acknowledged_by: Mapped[Optional[str]]   = mapped_column(String(128), nullable=True)


class CalibrationEvent(Base):
    __tablename__ = "calibration_events"

    id:                      Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    timestamp:               Mapped[datetime]  = mapped_column(DateTime, server_default=func.now())
    lab_pol_actual:          Mapped[float]     = mapped_column(Float, nullable=False)
    model_pol_predicted:     Mapped[float]     = mapped_column(Float, nullable=False)
    error:                   Mapped[float]     = mapped_column(Float, nullable=False)
    triggered_recalibration: Mapped[bool]      = mapped_column(Boolean, nullable=False, default=False)


class MillSettings(Base):
    __tablename__ = "mill_settings"

    id:                    Mapped[int]          = mapped_column(Integer, primary_key=True, default=1)
    mill_name:             Mapped[str]          = mapped_column(String(256), nullable=False)
    mill_location:         Mapped[str]          = mapped_column(String(256), nullable=False)
    daily_capacity_tonnes: Mapped[int]          = mapped_column(Integer, nullable=False, default=2000)
    min_acceptable_pol:    Mapped[float]        = mapped_column(Float, nullable=False, default=12.0)
    premium_threshold:     Mapped[float]        = mapped_column(Float, nullable=False, default=18.5)
    grade_a_threshold:     Mapped[float]        = mapped_column(Float, nullable=False, default=17.0)
    grade_b_threshold:     Mapped[float]        = mapped_column(Float, nullable=False, default=15.5)
    grade_c_threshold:     Mapped[float]        = mapped_column(Float, nullable=False, default=14.0)
    price_per_grade:       Mapped[Optional[Any]] = mapped_column(JSON, nullable=True)
    updated_at:            Mapped[datetime]     = mapped_column(DateTime, server_default=func.now())


# ── Dependency injection ───────────────────────────────────────────────────────
async def get_db() -> AsyncGenerator[AsyncSession, None]:  # type: ignore[override]
    async with AsyncSessionLocal() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise


async def init_db() -> None:
    """Create all tables on startup."""
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
