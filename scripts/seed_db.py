#!/usr/bin/env python3
"""
Seed the CaneIQ database with synthetic grading sessions and alerts.

Usage:
  python scripts/seed_db.py [--sessions N] [--reset]
"""
import asyncio
import argparse
import sys
import uuid
from datetime import datetime, timedelta
from pathlib import Path
import random

# Add backend to path
sys.path.insert(0, str(Path(__file__).parent.parent / "backend"))


async def seed(n_sessions: int = 500, reset: bool = False):
    from app.models.database import GradingSession, Alert, init_db, engine, Base
    from app.ml.synthetic_data import generate_sample, pol_to_grade
    from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

    print(f"[seed_db] Connecting to database...")
    await init_db()

    if reset:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.drop_all)
            await conn.run_sync(Base.metadata.create_all)
        print("[seed_db] Database reset complete")

    AsyncSessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

    import numpy as np
    rng = np.random.default_rng(42)

    async with AsyncSessionLocal() as session:
        print(f"[seed_db] Seeding {n_sessions} grading sessions...")

        now = datetime.utcnow()
        for i in range(n_sessions):
            sample = generate_sample(rng=rng)
            pol = sample["pol_percentage"]
            grade = pol_to_grade(pol)

            # Spread over last 30 days
            ts = now - timedelta(days=rng.uniform(0, 30), hours=rng.uniform(0, 24))

            s = GradingSession(
                id=uuid.uuid4(),
                truck_id=f"TRK-{rng.integers(1, 200):03d}",
                farmer_id=f"FRM-{rng.integers(1, 50):03d}",
                variety=sample["variety"],
                brix=sample["brix"],
                pol_percentage=pol,
                moisture=sample["moisture"],
                fiber_percentage=sample["fiber_percentage"],
                weight_tonnes=sample["weight_tonnes"],
                temperature=sample["temperature"],
                grade=grade,
                confidence=round(float(rng.uniform(0.70, 0.98)), 3),
                model_version="v1.0.0",
                processing_time_ms=round(float(rng.uniform(35, 65)), 1),
                created_at=ts,
            )
            session.add(s)

        # Seed some alerts
        alert_types = ["DRIFT_DETECTED", "LOW_CONFIDENCE", "SENSOR_ANOMALY"]
        severities = ["LOW", "MEDIUM", "HIGH", "CRITICAL"]
        for j in range(20):
            a = Alert(
                id=uuid.uuid4(),
                alert_type=rng.choice(alert_types),
                severity=rng.choice(severities),
                title=f"Test alert #{j+1}",
                message="This is a seeded test alert for development.",
                is_resolved=bool(rng.choice([True, False])),
                created_at=now - timedelta(days=rng.uniform(0, 7)),
            )
            session.add(a)

        await session.commit()
        print(f"[seed_db] ✓ Seeded {n_sessions} sessions and 20 alerts")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--sessions", type=int, default=500)
    parser.add_argument("--reset", action="store_true")
    args = parser.parse_args()
    asyncio.run(seed(n_sessions=args.sessions, reset=args.reset))
