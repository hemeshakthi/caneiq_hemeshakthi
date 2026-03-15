#!/usr/bin/env python3
"""
Train CaneIQ ML ensemble and save model artifacts.

Usage:
  python scripts/train_models.py [--samples N] [--seed S]

Output:
  ml_research/model_artifacts/caneiq_ensemble.joblib
  ml_research/model_artifacts/model_metrics.json
"""
import argparse
import json
import sys
import time
from pathlib import Path

# Add backend to path
sys.path.insert(0, str(Path(__file__).parent.parent / "backend"))


def train(n_samples: int = 8000, seed: int = 42):
    print("=" * 60)
    print("  CaneIQ ML Training Pipeline")
    print("=" * 60)

    from app.ml.ensemble import EnsembleModel
    from app.ml.synthetic_data import generate_dataset

    # Ensure artifacts directory exists
    artifacts_dir = Path("ml_research/model_artifacts")
    artifacts_dir.mkdir(parents=True, exist_ok=True)

    # 1. Generate data
    print(f"\n[1/4] Generating {n_samples} synthetic training samples (seed={seed})...")
    t0 = time.perf_counter()
    X, y = generate_dataset(n_samples=n_samples, seed=seed)
    print(f"      Done in {time.perf_counter() - t0:.1f}s | Features: {X.shape[1]}")

    # 2. Train
    print("\n[2/4] Training XGBoost + Random Forest ensemble...")
    model = EnsembleModel()
    t0 = time.perf_counter()
    metrics = model.train(n_samples=n_samples)
    print(f"      Training complete in {time.perf_counter() - t0:.1f}s")

    # 3. Results
    print("\n[3/4] Evaluation metrics:")
    print(f"      MAE  : {metrics['mae']:.4f} (target ≤ 0.25)")
    print(f"      RMSE : {metrics['rmse']:.4f} (target ≤ 0.35)")
    print(f"      R²   : {metrics['r2']:.4f} (target ≥ 0.90)")
    print(f"      Features: {metrics['feature_count']}")

    gate_pass = metrics['mae'] <= 0.25 and metrics['r2'] >= 0.90
    if not gate_pass:
        print("\n  ⚠ WARNING: Model does not meet quality gates!")
        print("    Increase --samples or tune hyperparameters.")
    else:
        print("\n  ✓ All quality gates passed!")

    # 4. Save drift reference
    print("\n[4/4] Saving reference distribution for drift detection...")
    reference = {
        "brix": X["brix"].tolist(),
        "moisture": X["moisture"].tolist(),
        "fiber_percentage": X["fiber_percentage"].tolist(),
    }
    ref_path = artifacts_dir / "drift_reference.json"
    with open(ref_path, "w") as f:
        json.dump(reference, f)
    print(f"      Saved to {ref_path}")

    print("\n" + "=" * 60)
    print(f"  Artifacts saved to: {artifacts_dir.resolve()}")
    print("  - caneiq_ensemble.joblib")
    print("  - model_metrics.json")
    print("  - drift_reference.json")
    print("=" * 60 + "\n")

    return metrics


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Train CaneIQ ML models")
    parser.add_argument("--samples", type=int, default=8000, help="Number of training samples")
    parser.add_argument("--seed",    type=int, default=42,   help="Random seed")
    args = parser.parse_args()

    metrics = train(n_samples=args.samples, seed=args.seed)
    sys.exit(0 if metrics["mae"] <= 0.25 else 1)
