"""SQLAlchemy 2.0 async database models for CaneIQ."""
import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    JSON,
    func,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

from app.config import settings


# ── Engine & Session ─────────────────────────────────────────────────────────
engine = create_async_engine(
    settings.database_url,
    echo=settings.debug,
    pool_size=10,
    max_overflow=20,
    pool_pre_ping=True,
)

AsyncSessionLocal = async_sessionmaker(
    engine,
    class_=AsyncSession,
    expire_on_commit=False,
)


async def get_db() -> AsyncSession:
    async with AsyncSessionLocal() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise


# ── Base ─────────────────────────────────────────────────────────────────────
class Base(DeclarativeBase):
    pass


# ── Models ───────────────────────────────────────────────────────────────────
class GradingSession(Base):
    """A single sugarcane truck / batch grading event."""

    __tablename__ = "grading_sessions"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    truck_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    farmer_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    variety: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)

    # ── Sensor readings ───────────────────────────────────────────────────────
    brix: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    pol_percentage: Mapped[float] = mapped_column(Float, nullable=False)
    moisture: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    fiber_percentage: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    weight_tonnes: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    temperature: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    nir_spectrum: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)

    # ── ML outputs ────────────────────────────────────────────────────────────
    grade: Mapped[str] = mapped_column(String(8), nullable=False)
    confidence: Mapped[float] = mapped_column(Float, nullable=False)
    shap_values: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    model_version: Mapped[str] = mapped_column(String(32), default="v1.0.0")

    # ── Metadata ─────────────────────────────────────────────────────────────
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    processing_time_ms: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    edge_device_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)

    # ── Relationships ────────────────────────────────────────────────────────
    alerts: Mapped[list["Alert"]] = relationship(back_populates="grading_session")


class Alert(Base):
    """System-generated alert for anomalies or quality issues."""

    __tablename__ = "alerts"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    grading_session_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True), ForeignKey("grading_sessions.id"), nullable=True
    )
    alert_type: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    severity: Mapped[str] = mapped_column(String(16), nullable=False)  # LOW, MEDIUM, HIGH, CRITICAL
    title: Mapped[str] = mapped_column(String(256), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    is_resolved: Mapped[bool] = mapped_column(Boolean, default=False)
    resolved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    metadata_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)

    grading_session: Mapped[Optional["GradingSession"]] = relationship(
        back_populates="alerts"
    )


class ROIRecord(Base):
    """ROI calculation record."""

    __tablename__ = "roi_records"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    period_start: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    period_end: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    total_sessions: Mapped[int] = mapped_column(Integer, nullable=False)
    avg_pol_manual: Mapped[float] = mapped_column(Float, nullable=False)
    avg_pol_ai: Mapped[float] = mapped_column(Float, nullable=False)
    revenue_gain: Mapped[float] = mapped_column(Float, nullable=False)
    cost_saving: Mapped[float] = mapped_column(Float, nullable=False)
    roi_percentage: Mapped[float] = mapped_column(Float, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


async def init_db() -> None:
    """Create all tables."""
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
