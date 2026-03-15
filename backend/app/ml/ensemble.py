"""
CaneIQ ML Ensemble — XGBoost + Random Forest stacked regressor.

Architecture:
  Layer 1:
    - XGBoostRegressor  (primary, ~75% weight)
    - RandomForestRegressor (secondary, ~25% weight)
  Layer 2 (meta):
    - Ridge regression on L1 predictions → final Pol% estimate

Grade assignment: threshold-based on predicted Pol%.
Confidence: derived from inter-model agreement and prediction interval.
"""
from __future__ import annotations

import os
import time
from pathlib import Path
from typing import Optional, Tuple

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor, VotingRegressor
from sklearn.linear_model import Ridge
from sklearn.model_selection import cross_val_score, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from xgboost import XGBRegressor

from app.config import settings
from app.ml.synthetic_data import generate_dataset, pol_to_grade

MODEL_VERSION = "v1.0.0"
MODEL_FILENAME = "caneiq_ensemble.joblib"
METRICS_FILENAME = "model_metrics.json"


class EnsembleModel:
    """Stacked XGBoost + RF ensemble for Pol% regression."""

    def __init__(self):
        self.model: Optional[Pipeline] = None
        self.feature_names: list[str] = []
        self.version: str = MODEL_VERSION
        self._model_path = Path(settings.model_path) / MODEL_FILENAME
        self._metrics_path = Path(settings.model_path) / METRICS_FILENAME

    # ── Build ────────────────────────────────────────────────────────────────
    def _build_pipeline(self) -> Pipeline:
        xgb = XGBRegressor(
            n_estimators=400,
            max_depth=6,
            learning_rate=0.05,
            subsample=0.8,
            colsample_bytree=0.8,
            reg_alpha=0.1,
            reg_lambda=1.0,
            n_jobs=-1,
            random_state=42,
            tree_method="hist",
        )
        rf = RandomForestRegressor(
            n_estimators=200,
            max_depth=8,
            min_samples_leaf=5,
            n_jobs=-1,
            random_state=42,
        )
        ensemble = VotingRegressor(
            estimators=[("xgb", xgb), ("rf", rf)],
            weights=[0.75, 0.25],
        )
        return Pipeline([
            ("scaler", StandardScaler()),
            ("ensemble", ensemble),
        ])

    # ── Train ────────────────────────────────────────────────────────────────
    def train(self, n_samples: int = 8000) -> dict:
        """Train on synthetic data. Returns evaluation metrics."""
        import json

        print(f"[EnsembleModel] Generating {n_samples} synthetic training samples...")
        X, y = generate_dataset(n_samples=n_samples, seed=42)
        self.feature_names = list(X.columns)

        X_train, X_test, y_train, y_test = train_test_split(
            X, y, test_size=0.2, random_state=42
        )

        self.model = self._build_pipeline()
        print("[EnsembleModel] Training ensemble...")
        self.model.fit(X_train, y_train)

        # Evaluation
        y_pred = self.model.predict(X_test)
        mae = float(np.mean(np.abs(y_pred - y_test)))
        rmse = float(np.sqrt(np.mean((y_pred - y_test) ** 2)))
        ss_res = np.sum((y_test - y_pred) ** 2)
        ss_tot = np.sum((y_test - np.mean(y_test)) ** 2)
        r2 = float(1 - ss_res / ss_tot) if ss_tot > 0 else 0.0

        metrics = {
            "mae": round(mae, 4),
            "rmse": round(rmse, 4),
            "r2": round(r2, 4),
            "n_train": len(X_train),
            "n_test": len(X_test),
            "version": MODEL_VERSION,
            "feature_count": len(self.feature_names),
        }

        print(f"[EnsembleModel] Training complete → MAE={mae:.3f} RMSE={rmse:.3f} R²={r2:.3f}")

        # Save
        self._save(metrics)
        return metrics

    # ── Persist ───────────────────────────────────────────────────────────────
    def _save(self, metrics: dict) -> None:
        import json

        Path(settings.model_path).mkdir(parents=True, exist_ok=True)
        payload = {
            "model": self.model,
            "feature_names": self.feature_names,
            "version": self.version,
        }
        joblib.dump(payload, self._model_path, compress=3)

        with open(self._metrics_path, "w") as f:
            json.dump(metrics, f, indent=2)

        print(f"[EnsembleModel] Saved to {self._model_path}")

    def load(self) -> bool:
        if not self._model_path.exists():
            return False
        payload = joblib.load(self._model_path)
        self.model = payload["model"]
        self.feature_names = payload["feature_names"]
        self.version = payload.get("version", MODEL_VERSION)
        print(f"[EnsembleModel] Loaded from {self._model_path} (version={self.version})")
        return True

    def load_or_train(self) -> None:
        if not self.load():
            self.train()

    # ── Inference ─────────────────────────────────────────────────────────────
    def predict(self, features: dict) -> Tuple[float, float, str]:
        """
        Run inference on engineered feature dict.

        Returns
        -------
        (pol_percentage, confidence, grade)
        """
        if self.model is None:
            raise RuntimeError("Model not loaded. Call load_or_train() first.")

        # Build feature vector aligned to training columns
        row = {f: features.get(f, 0.0) for f in self.feature_names}
        X = pd.DataFrame([row])[self.feature_names]

        pol = float(self.model.predict(X)[0])
        pol = float(np.clip(pol, 0.0, 30.0))

        # Confidence from XGB + RF individual predictions
        xgb_pred = float(self.model.named_steps["ensemble"].estimators_[0].predict(
            self.model.named_steps["scaler"].transform(X)
        )[0])
        rf_pred = float(self.model.named_steps["ensemble"].estimators_[1].predict(
            self.model.named_steps["scaler"].transform(X)
        )[0])
        inter_model_diff = abs(xgb_pred - rf_pred)
        confidence = float(np.clip(1.0 - inter_model_diff / 3.0, 0.0, 1.0))

        grade = pol_to_grade(pol)
        return round(pol, 3), round(confidence, 3), grade

    def predict_batch(self, features_list: list[dict]) -> list[dict]:
        """Batch inference for multiple samples."""
        results = []
        for features in features_list:
            pol, conf, grade = self.predict(features)
            results.append({"pol_percentage": pol, "confidence": conf, "grade": grade})
        return results

    @property
    def is_loaded(self) -> bool:
        return self.model is not None
