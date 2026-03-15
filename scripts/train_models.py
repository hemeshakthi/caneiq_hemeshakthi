#!/usr/bin/env python3
"""
CaneIQ model training + causal validation script.

Steps
─────
1.  Generate 6 000 synthetic readings (seed=42)
2.  Print grade distribution
3.  Train CaneIQEnsemble (XGB + Ridge + Image + meta-learner)
4.  Print TrainingReport with ASCII bar chart of top-10 feature importances
5.  Run 5 CAUSAL CORRECTNESS TESTS (adversarial validation)
6.  Save models to ml_research/model_artifacts/
7.  Print summary; exit 0 if ≥4 tests pass, exit 1 if <4

Causal tests
────────────
A model that merely memorises training correlations will fail these tests.
Each test isolates one causal variable, holding all others constant (or using
force_grade constraints), and asserts the direction of the effect.

Usage
-----
    python scripts/train_models.py [--samples N] [--seed S] [--skip-install]
"""
from __future__ import annotations

import argparse
import copy
import sys
import time
from datetime import datetime
from pathlib import Path

# ── Path setup ────────────────────────────────────────────────────────────────
REPO_ROOT = Path(__file__).resolve().parent.parent
BACKEND   = REPO_ROOT / "backend"
sys.path.insert(0, str(BACKEND))

import numpy as np


# ── Helpers ───────────────────────────────────────────────────────────────────
def _bar(value: float, total: float, width: int = 30) -> str:
    filled = int(round(value / max(total, 1e-9) * width))
    return "█" * filled + "░" * (width - filled)


def _print_divider(char: str = "═", n: int = 70) -> None:
    print(char * n)


def _pass_fail(passed: bool) -> str:
    return "✓ PASS" if passed else "✗ FAIL"


def _make_manual_reading(
    generator,
    variety_code: str,
    field_zone: str,
    harvest_age_days: int,
    ambient_temp_c: float,
    moisture_proxy: float,
    truck_id: str = "TEST",
) -> object:
    """
    Construct a CaneReading with fully explicit parameters.

    NIR spectrum and image embedding are generated from the provided
    physical parameters using the generator's synthesis functions,
    so the spectral modality is internally consistent with the agronomy.
    """
    from app.ml.synthetic_data import CaneReading, SyntheticCaneDataGenerator

    rng = np.random.default_rng(999)

    # Compute ground-truth pol using the causal formula
    # (mirrors SyntheticCaneDataGenerator._generate_unconstrained)
    from app.ml.synthetic_data import (
        VARIETY_OFFSETS, ZONE_OFFSETS, ZONE_MOISTURE_BIAS
    )

    variety_offset = VARIETY_OFFSETS.get(variety_code, 0.0)
    zone_offset    = ZONE_OFFSETS.get(field_zone, 0.0)
    age_eff        = SyntheticCaneDataGenerator._harvest_age_effect(harvest_age_days)
    moist_eff      = SyntheticCaneDataGenerator._moisture_effect(moisture_proxy)
    temp_eff       = SyntheticCaneDataGenerator._temp_effect(ambient_temp_c)

    preliminary_pol = 16.5 + variety_offset + zone_offset + age_eff + moist_eff + temp_eff

    nir = SyntheticCaneDataGenerator.generate_nir_spectrum(preliminary_pol, moisture_proxy, rng=rng)
    nir_sucrose_mean = float(np.mean(nir[48:52]))
    nir_feedback     = max(0.0, (nir_sucrose_mean - 0.45) * 2.0)
    pol_actual       = float(np.clip(preliminary_pol + nir_feedback, 11.0, 22.5))

    # Image embedding (deterministic for test reproducibility)
    image_emb = generator._generate_image_embedding(pol_actual, moisture_proxy)

    return CaneReading(
        truck_id=truck_id,
        timestamp=datetime.utcnow(),
        image_embedding=image_emb,
        nir_spectrum_raw=nir,
        moisture_proxy=moisture_proxy,
        truck_weight_tonnes=25.0,
        variety_code=variety_code,
        harvest_age_days=harvest_age_days,
        field_zone=field_zone,
        ambient_temp_c=ambient_temp_c,
        pol_pct_actual=pol_actual,
        is_drift_sample=False,
    )


# ── Main ──────────────────────────────────────────────────────────────────────
def main(n_samples: int = 6000, seed: int = 42) -> int:
    from app.ml.synthetic_data import SyntheticCaneDataGenerator
    from app.ml.ensemble import CaneIQEnsemble, assign_grade

    _print_divider()
    print("  CaneIQ — ML Training & Causal Validation")
    print(f"  Samples: {n_samples:,}   Seed: {seed}   Start: {datetime.now():%H:%M:%S}")
    _print_divider()

    # ── 1. Generate dataset ───────────────────────────────────────────────────
    print(f"\n[1/6] Generating {n_samples:,} synthetic readings (seed={seed})…")
    gen = SyntheticCaneDataGenerator(seed=seed)
    readings = gen.generate_batch(n=n_samples)

    # ── 2. Grade distribution ─────────────────────────────────────────────────
    grade_counts: dict[str, int] = {}
    for r in readings:
        g = assign_grade(r.pol_pct_actual)
        grade_counts[g] = grade_counts.get(g, 0) + 1

    print("\n[2/6] Grade distribution:")
    for grade in ("PREMIUM", "GRADE_A", "GRADE_B", "GRADE_C", "SUBSTANDARD"):
        cnt = grade_counts.get(grade, 0)
        pct = cnt / n_samples * 100
        print(f"      {grade:<12} {cnt:5d}  ({pct:5.1f}%)  {_bar(cnt, max(grade_counts.values()))}")

    pol_vals = np.array([r.pol_pct_actual for r in readings])
    print(f"\n      Pol% — mean: {pol_vals.mean():.2f}  std: {pol_vals.std():.2f}  "
          f"range: {pol_vals.min():.1f}–{pol_vals.max():.1f}")

    # ── 3. Train ensemble ─────────────────────────────────────────────────────
    print(f"\n[3/6] Training CaneIQ stacking ensemble…")
    t0 = time.perf_counter()
    ensemble = CaneIQEnsemble()
    report   = ensemble.train(readings)
    elapsed  = time.perf_counter() - t0

    # ── 4. Training report ────────────────────────────────────────────────────
    print(f"\n[4/6] Training report  ({elapsed:.1f}s)")
    _print_divider("─")
    print(f"  MAE          : {report.mae:.4f}  (target ≤ 0.25)")
    print(f"  RMSE         : {report.rmse:.4f}")
    print(f"  R²           : {report.r2:.4f}  (target ≥ 0.88)")
    print(f"  CV MAE       : {report.cv_mae_mean:.4f} ± {report.cv_mae_std:.4f}")
    print(f"  XGB train MAE: {report.xgb_mae:.4f}")
    print(f"  Ridge MAE    : {report.ridge_mae:.4f}")
    print(f"  Train / Test : {report.n_train:,} / {report.n_test:,}")
    _print_divider("─")
    print("  Top-10 feature importances (XGBoost):")
    max_imp = max(report.feature_importance_top10.values(), default=1e-9)
    for fname, imp in report.feature_importance_top10.items():
        display = fname.replace("_", " ")[:38]
        print(f"    {display:<40} {_bar(imp, max_imp, 20)} {imp:.4f}")
    _print_divider("─")

    quality_ok = report.mae <= 0.25 and report.r2 >= 0.88
    status = "✓ Quality gates passed" if quality_ok else "⚠ Quality below target"
    print(f"\n  {status}  (MAE={report.mae:.4f}, R²={report.r2:.4f})")

    # ── 5. Causal correctness tests ───────────────────────────────────────────
    print(f"\n[5/6] Causal correctness tests")
    _print_divider("─")

    test_results: list[tuple[str, bool, str]] = []

    # ── TEST 1: PREMIUM vs GRADE_C ────────────────────────────────────────────
    test_name = "Premium vs Grade-C grade constraint"
    try:
        r_premium = gen.generate_single(force_grade="PREMIUM",  truck_id="TEST-P")
        r_grade_c = gen.generate_single(force_grade="GRADE_C",  truck_id="TEST-C")
        pred_p = ensemble.predict(r_premium)
        pred_c = ensemble.predict(r_grade_c)
        passed = pred_p.pol_pct > pred_c.pol_pct + 1.0
        detail = (f"PREMIUM={pred_p.pol_pct:.2f}%  GRADE_C={pred_c.pol_pct:.2f}%  "
                  f"Δ={pred_p.pol_pct-pred_c.pol_pct:.2f}  (need >1.0)")
    except Exception as exc:
        passed = False
        detail = f"Exception: {exc}"
    test_results.append((test_name, passed, detail))
    print(f"  T1 {_pass_fail(passed)}: {test_name}")
    print(f"     {detail}")

    # ── TEST 2: Dry vs Wet moisture (64% vs 84%) ──────────────────────────────
    test_name = "Low moisture (64%) > High moisture (84%) on Pol%"
    try:
        common = dict(variety_code="CO-86032", field_zone="Zone-C",
                      harvest_age_days=320, ambient_temp_c=30.0)
        r_dry = _make_manual_reading(gen, moisture_proxy=64.0, truck_id="TEST-DRY", **common)
        r_wet = _make_manual_reading(gen, moisture_proxy=84.0, truck_id="TEST-WET", **common)
        pred_dry = ensemble.predict(r_dry)
        pred_wet = ensemble.predict(r_wet)
        passed   = pred_dry.pol_pct > pred_wet.pol_pct + 0.5
        detail   = (f"Dry(64%)={pred_dry.pol_pct:.2f}%  Wet(84%)={pred_wet.pol_pct:.2f}%  "
                    f"Δ={pred_dry.pol_pct - pred_wet.pol_pct:.2f}  (need >0.5)")
    except Exception as exc:
        passed = False
        detail = f"Exception: {exc}"
    test_results.append((test_name, passed, detail))
    print(f"\n  T2 {_pass_fail(passed)}: {test_name}")
    print(f"     {detail}")

    # ── TEST 3: CO-0238 (+1.8%) vs CO-8014 (−1.2%), same conditions ──────────
    test_name = "High-Pol variety (CO-0238) > Low-Pol variety (CO-8014)"
    try:
        common = dict(field_zone="Zone-C", harvest_age_days=315,
                      ambient_temp_c=31.0, moisture_proxy=72.0)
        r_high = _make_manual_reading(gen, variety_code="CO-0238",  truck_id="TEST-HIGH", **common)
        r_low  = _make_manual_reading(gen, variety_code="CO-8014",  truck_id="TEST-LOW",  **common)
        pred_h = ensemble.predict(r_high)
        pred_l = ensemble.predict(r_low)
        passed = pred_h.pol_pct > pred_l.pol_pct
        detail = (f"CO-0238={pred_h.pol_pct:.2f}%  CO-8014={pred_l.pol_pct:.2f}%  "
                  f"Δ={pred_h.pol_pct - pred_l.pol_pct:.2f}  (need >0)")
    except Exception as exc:
        passed = False
        detail = f"Exception: {exc}"
    test_results.append((test_name, passed, detail))
    print(f"\n  T3 {_pass_fail(passed)}: {test_name}")
    print(f"     {detail}")

    # ── TEST 4: Mature (325d) vs Immature (255d) ──────────────────────────────
    test_name = "Mature cane (325d) > Immature cane (255d) on Pol%"
    try:
        common = dict(variety_code="CO-86032", field_zone="Zone-C",
                      ambient_temp_c=30.0, moisture_proxy=72.0)
        r_mat = _make_manual_reading(gen, harvest_age_days=325, truck_id="TEST-MAT", **common)
        r_imm = _make_manual_reading(gen, harvest_age_days=255, truck_id="TEST-IMM", **common)
        pred_m = ensemble.predict(r_mat)
        pred_i = ensemble.predict(r_imm)
        passed = pred_m.pol_pct > pred_i.pol_pct + 0.5
        detail = (f"Mature(325d)={pred_m.pol_pct:.2f}%  Immature(255d)={pred_i.pol_pct:.2f}%  "
                  f"Δ={pred_m.pol_pct - pred_i.pol_pct:.2f}  (need >0.5)")
    except Exception as exc:
        passed = False
        detail = f"Exception: {exc}"
    test_results.append((test_name, passed, detail))
    print(f"\n  T4 {_pass_fail(passed)}: {test_name}")
    print(f"     {detail}")

    # ── TEST 5: Zone-A (+1.2%) vs Zone-F (−1.5%) ─────────────────────────────
    test_name = "Premium zone (Zone-A) > Worst zone (Zone-F) on Pol%"
    try:
        common = dict(variety_code="CO-86032", harvest_age_days=315,
                      ambient_temp_c=30.0, moisture_proxy=72.0)
        r_a = _make_manual_reading(gen, field_zone="Zone-A", truck_id="TEST-ZA", **common)
        r_f = _make_manual_reading(gen, field_zone="Zone-F", truck_id="TEST-ZF", **common)
        pred_a = ensemble.predict(r_a)
        pred_f = ensemble.predict(r_f)
        passed = pred_a.pol_pct > pred_f.pol_pct
        detail = (f"Zone-A={pred_a.pol_pct:.2f}%  Zone-F={pred_f.pol_pct:.2f}%  "
                  f"Δ={pred_a.pol_pct - pred_f.pol_pct:.2f}  (need >0)")
    except Exception as exc:
        passed = False
        detail = f"Exception: {exc}"
    test_results.append((test_name, passed, detail))
    print(f"\n  T5 {_pass_fail(passed)}: {test_name}")
    print(f"     {detail}")

    # ── Causal test summary ───────────────────────────────────────────────────
    n_passed = sum(1 for _, p, _ in test_results if p)
    _print_divider("─")
    print(f"\n  Causal correctness: {n_passed}/5 tests passed")
    if n_passed == 5:
        print("  🏆 All causal tests passed — model learned correct causal structure")
    elif n_passed >= 4:
        print("  ✓ ≥4/5 causal tests passed — model meets production threshold")
    else:
        print("  ✗ <4/5 passed — model may have learned spurious correlations")
        print("    Suggestions: increase --samples, check feature engineering")

    # ── 6. Save models ────────────────────────────────────────────────────────
    artifacts_dir = REPO_ROOT / "ml_research" / "model_artifacts"
    print(f"\n[6/6] Saving models to {artifacts_dir}…")
    ensemble.save(artifacts_dir)

    # Also save a drift reference (key NIR/tabular distributions)
    import json
    from app.ml.feature_engineering import FeatureEngineer
    fe = FeatureEngineer()
    df = fe.readings_to_dataframe(readings[:2000])  # reference subset
    drift_ref = {
        col: df[col].tolist()
        for col in ["nir_sucrose_band_1680nm", "nir_moisture_band_1450nm",
                    "moisture_proxy", "harvest_age_normalized", "nir_sucrose_moisture_ratio"]
        if col in df.columns
    }
    ref_path = artifacts_dir / "drift_reference.json"
    with open(ref_path, "w") as f:
        json.dump(drift_ref, f)
    print(f"      Drift reference saved → {ref_path.name}")

    # ── Final summary ─────────────────────────────────────────────────────────
    _print_divider()
    print("  CaneIQ models ready for inference")
    print(f"  MAE={report.mae:.4f}  R²={report.r2:.4f}  Causal={n_passed}/5")
    print(f"  Artifacts: {artifacts_dir.resolve()}")
    _print_divider()

    # Exit code: 0 if ≥4 causal tests pass, else 1
    return 0 if n_passed >= 4 else 1


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Train CaneIQ ML ensemble")
    parser.add_argument("--samples", type=int, default=6000, help="Training samples")
    parser.add_argument("--seed",    type=int, default=42,   help="Random seed")
    args = parser.parse_args()

    exit_code = main(n_samples=args.samples, seed=args.seed)
    sys.exit(exit_code)
