#!/usr/bin/env python3
"""
CaneIQ live grading simulation.

Generates continuous synthetic truck arrivals and POSTs them to the running API,
printing a live grading ticker in the terminal.

Usage:
  python scripts/demo_simulation.py [--api URL] [--rate TRUCKS_PER_MIN] [--duration MINS]
"""
import argparse
import json
import sys
import time
from datetime import datetime
from pathlib import Path

import httpx
import numpy as np

sys.path.insert(0, str(Path(__file__).parent.parent / "backend"))

GRADE_ICONS = {"A": "🟢", "B": "🟡", "C": "🟠", "D": "🔴", "R": "⛔"}
CONFIDENCE_ICONS = {"HIGH": "✓✓", "MEDIUM": "✓", "LOW": "?"}


def run_simulation(api_url: str, trucks_per_min: float = 6.0, duration_mins: float = 5.0):
    from app.ml.synthetic_data import generate_sample

    rng = np.random.default_rng()
    interval_s = 60.0 / trucks_per_min
    total_trucks = int(trucks_per_min * duration_mins)
    client = httpx.Client(base_url=api_url, timeout=10.0)

    print("\n" + "═" * 70)
    print("  CaneIQ Live Grading Simulation")
    print(f"  API: {api_url}")
    print(f"  Rate: {trucks_per_min} trucks/min | Duration: {duration_mins} min")
    print("═" * 70)
    print(f"  {'TIME':<10} {'TRUCK':<12} {'POL%':<8} {'GRADE':<8} {'CONF':<8} {'LATENCY'}")
    print("─" * 70)

    stats = {"total": 0, "grades": {}, "pol_sum": 0.0, "errors": 0}

    for i in range(total_trucks):
        sample = generate_sample(rng=rng)
        truck_id = f"TRK-{rng.integers(1, 999):03d}"

        payload = {
            "truck_id": truck_id,
            "variety": sample["variety"],
            "brix": sample["brix"],
            "moisture": sample["moisture"],
            "fiber_percentage": sample["fiber_percentage"],
            "weight_tonnes": sample["weight_tonnes"],
            "temperature": sample["temperature"],
        }

        try:
            t0 = time.perf_counter()
            resp = client.post("/api/v1/grading/predict", json=payload)
            latency_ms = (time.perf_counter() - t0) * 1000

            if resp.status_code == 200:
                data = resp.json()
                grade = data["grade"]
                pol = data["pol_percentage"]
                conf_band = data["confidence_band"]
                icon = GRADE_ICONS.get(grade, "?")
                ts = datetime.now().strftime("%H:%M:%S")

                print(
                    f"  {ts:<10} {truck_id:<12} {pol:<8.2f} "
                    f"{icon} {grade:<6} {CONFIDENCE_ICONS.get(conf_band,'?'):<8} "
                    f"{latency_ms:.0f}ms"
                )

                stats["total"] += 1
                stats["pol_sum"] += pol
                stats["grades"][grade] = stats["grades"].get(grade, 0) + 1
            else:
                print(f"  ERROR: {resp.status_code} — {resp.text[:80]}")
                stats["errors"] += 1

        except httpx.ConnectError:
            print(f"  ✗ Cannot connect to {api_url} — is the backend running?")
            print("    Run: cd backend && uvicorn app.main:app --reload")
            sys.exit(1)
        except Exception as exc:
            print(f"  ✗ {exc}")
            stats["errors"] += 1

        if i < total_trucks - 1:
            time.sleep(interval_s)

    # Summary
    print("═" * 70)
    print(f"  SIMULATION COMPLETE — {stats['total']} trucks graded")
    if stats["total"] > 0:
        print(f"  Avg Pol%: {stats['pol_sum'] / stats['total']:.2f}%")
        print(f"  Grade distribution: {json.dumps(stats['grades'])}")
    if stats["errors"]:
        print(f"  Errors: {stats['errors']}")
    print("═" * 70 + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="CaneIQ live demo simulation")
    parser.add_argument("--api",      default="http://localhost:8000", help="Backend API URL")
    parser.add_argument("--rate",     type=float, default=6.0,  help="Trucks per minute")
    parser.add_argument("--duration", type=float, default=2.0,  help="Duration in minutes")
    args = parser.parse_args()
    run_simulation(api_url=args.api, trucks_per_min=args.rate, duration_mins=args.duration)
