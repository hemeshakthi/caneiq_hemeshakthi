#!/usr/bin/env python3
"""
Seed the CaneIQ database with demo trucks, grading sessions, mill settings, and alerts.

Usage (standalone):
  cd caneiq/backend
  python ../scripts/seed_db.py

Called automatically from app startup when DB is empty.
"""
from __future__ import annotations

import asyncio
import sys
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

# Make sure backend/app is importable when run standalone
_BACKEND = Path(__file__).parent.parent / "backend"
if str(_BACKEND) not in sys.path:
    sys.path.insert(0, str(_BACKEND))


TRUCKS = [
    {"truck_id": f"TN38-40{i:02d}", "vehicle_number": f"TN 38 AB 40{i:02d}",
     "driver_name": name, "farm_id": f"FARM-{(i%5)+1:03d}",
     "variety_code": variety, "field_zone": zone}
    for i, (name, variety, zone) in enumerate([
        ("Arumugam K",    "CO-86032", "Zone-A"),
        ("Murugesan R",   "CO-0238",  "Zone-A"),
        ("Selvam P",      "CO-86032", "Zone-B"),
        ("Kannan S",      "CO-99004", "Zone-B"),
        ("Rajan M",       "CO-0238",  "Zone-C"),
        ("Balamurugan T", "CO-86032", "Zone-C"),
        ("Velmurugan A",  "CoM-0265", "Zone-C"),
        ("Sundarajan N",  "CO-86032", "Zone-D"),
        ("Manikandan G",  "CO-8014",  "Zone-D"),
        ("Ponnusamy L",   "CO-99004", "Zone-E"),
        ("Karthikeyan V", "CO-86032", "Zone-E"),
        ("Suresh B",      "CO-0238",  "Zone-B"),
        ("Palaniswamy R", "CO-86032", "Zone-F"),
        ("Duraipandi M",  "CO-8014",  "Zone-F"),
        ("Thirumalai S",  "CoM-0265", "Zone-A"),
    ], start=1)
]

MILL_SETTINGS = {
    "id":                    1,
    "mill_name":             "Sri Chamundeswari Sugars Ltd",
    "mill_location":         "Erode, Tamil Nadu",
    "daily_capacity_tonnes": 2000,
    "min_acceptable_pol":    12.0,
    "premium_threshold":     18.5,
    "grade_a_threshold":     17.0,
    "grade_b_threshold":     15.5,
    "grade_c_threshold":     14.0,
    "price_per_grade": {
        "PREMIUM":     3200,
        "GRADE_A":     2950,
        "GRADE_B":     2700,
        "GRADE_C":     2400,
        "SUBSTANDARD": 1800,
    },
}

SEED_ALERTS = [
    {
        "alert_type":  "DRIFT",
        "severity":    "CRITICAL",
        "message":     "PSI score 0.28 on nir_sucrose_band_1680nm exceeds critical threshold (0.20). "
                       "Recommend immediate NIR sensor recalibration and model retraining review.",
        "acknowledged": False,
    },
    {
        "alert_type":  "SENSOR",
        "severity":    "WARNING",
        "message":     "Moisture proxy variance elevated in Zone-D over last 4 hours. "
                       "Possible sensor drift or environmental humidity change. Check calibration.",
        "acknowledged": False,
    },
    {
        "alert_type":  "INFO",
        "severity":    "INFO",
        "message":     "Daily target of 120 trucks achieved at 16:42. "
                       "Total weight processed: 3,024 tonnes. Average Pol%: 16.84.",
        "acknowledged": True,
    },
]


async def seed_demo_data(app_state: Any = None) -> None:
    """
    Seed trucks, 200 grading sessions over last 7 days, mill settings, and 3 alerts.
    Can be called from app startup (app_state provided) or standalone (app_state=None).
    """
    from app.models.database import (
        Alert, AsyncSessionLocal, GradingSession, MillSettings, Truck, init_db,
    )
    from app.ml.synthetic_data import SyntheticCaneDataGenerator

    await init_db()

    if app_state is not None:
        ensemble  = app_state.ensemble
        explainer = app_state.explainer
    else:
        # Standalone: load ensemble from disk
        from app.ml.ensemble import CaneIQEnsemble
        from app.ml.explainer import CaneIQExplainer
        from app.config import settings

        model_dir = Path(settings.model_path)
        if not model_dir.is_absolute():
            model_dir = (_BACKEND.parent / settings.model_path.lstrip("./")).resolve()

        ensemble = CaneIQEnsemble()
        ensemble.load_or_train(path=model_dir, n_samples=6000)
        explainer = CaneIQExplainer(ensemble)

    gen = SyntheticCaneDataGenerator(seed=42)

    async with AsyncSessionLocal() as db:
        # ── 1. Trucks ─────────────────────────────────────────────────────────
        for t in TRUCKS:
            existing = await db.get(Truck, t["truck_id"])
            if existing is None:
                db.add(Truck(**t))
        await db.flush()

        # ── 2. Grading sessions (200 over 7 days) ─────────────────────────────
        readings = gen.generate_historical(days=7, trucks_per_day=30)
        if len(readings) > 200:
            readings = readings[:200]

        now = datetime.now(timezone.utc)
        truck_ids = [t["truck_id"] for t in TRUCKS]

        for idx, reading in enumerate(readings):
            truck_id = truck_ids[idx % len(truck_ids)]

            try:
                prediction = ensemble.predict(reading)
            except Exception:
                continue

            session_ts = now - timedelta(days=7) + timedelta(
                seconds=int((idx / len(readings)) * 7 * 86400)
            )

            session = GradingSession(
                id                           = uuid.uuid4(),
                truck_id                     = truck_id,
                timestamp                    = session_ts,
                pol_pct                      = prediction.pol_pct,
                confidence                   = prediction.confidence,
                grade                        = prediction.grade,
                uncertainty_lower            = prediction.uncertainty_lower,
                uncertainty_upper            = prediction.uncertainty_upper,
                cnn_prediction               = prediction.image_prediction,
                xgb_prediction               = prediction.xgb_prediction,
                baseline_prediction          = prediction.ridge_prediction,
                modality_weights             = prediction.modality_weights,
                shap_values                  = None,
                natural_language_explanation = (
                    f"Truck {truck_id} graded {prediction.grade} at "
                    f"{prediction.pol_pct:.1f}% Pol (confidence {prediction.confidence:.0%})."
                ),
                inference_latency_ms         = prediction.inference_latency_ms,
                moisture_proxy               = reading.moisture_proxy,
                truck_weight_tonnes          = reading.truck_weight_tonnes,
                variety_code                 = reading.variety_code,
                field_zone                   = reading.field_zone,
                harvest_age_days             = reading.harvest_age_days,
                sensor_health_status         = "OK",
            )
            db.add(session)

        await db.flush()

        # ── 3. Mill settings (upsert) ──────────────────────────────────────────
        existing_ms = await db.get(MillSettings, 1)
        if existing_ms is None:
            db.add(MillSettings(**MILL_SETTINGS))
            await db.flush()

        # ── 4. Alerts ─────────────────────────────────────────────────────────
        for a in SEED_ALERTS:
            db.add(Alert(
                alert_type    = a["alert_type"],
                severity      = a["severity"],
                message       = a["message"],
                acknowledged  = a["acknowledged"],
                acknowledged_at = datetime.now(timezone.utc) if a["acknowledged"] else None,
                acknowledged_by = "System" if a["acknowledged"] else None,
            ))
        await db.flush()
        await db.commit()

    print(
        f"Database seeded: {len(readings)} sessions, "
        f"{len(TRUCKS)} trucks, {len(SEED_ALERTS)} alerts"
    )


if __name__ == "__main__":
    asyncio.run(seed_demo_data())
