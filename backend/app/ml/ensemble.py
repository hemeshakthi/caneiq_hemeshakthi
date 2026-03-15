"""
CaneIQ two-stage stacking ensemble for Pol% regression.

Architecture
────────────
Layer 1  (base models — trained independently):
  XGBoostPolRegressor   — 34 NIR+tabular features  (primary, ~65–80% meta weight)
  RidgePolRegressor     — 22 tabular-only features  (robust to NIR anomalies)
  ImagePolRegressor     — 32 image dims             (weak modality, strong regularisation)

Layer 2  (meta-learner):
  XGBRegressor  trained on out-of-fold (OOF) base predictions + tabular features.
  5-fold OOF prevents data leakage into the meta-learner.

Modality weights are derived from the meta-learner's XGBoost feature importances
on the three base-model predictions (features 0, 1, 2 of the meta input matrix).

Uncertainty
───────────
  uncertainty = max(train_residuals_std × 0.6,  model_spread × 0.5)
  confidence  = clip(1 − (uncertainty / pol) × 8, 0.40, 0.99) + 0.05 if spread < 0.3
"""
from __future__ import annotations

import logging
import time
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Optional

import joblib
import numpy as np
from sklearn.linear_model import Ridge
from sklearn.model_selection import KFold
from sklearn.preprocessing import StandardScaler
from xgboost import XGBRegressor

logger = logging.getLogger(__name__)

MODEL_VERSION = "v2.0.0"


# ── Grade thresholds ─────────────────────────────────────────────────────────
def assign_grade(pol: float) -> str:
    """Map Pol% to quality grade using mill-standard thresholds."""
    if pol >= 18.5:
        return "PREMIUM"
    elif pol >= 17.0:
        return "GRADE_A"
    elif pol >= 15.5:
        return "GRADE_B"
    elif pol >= 14.0:
        return "GRADE_C"
    return "SUBSTANDARD"


# ── Result dataclasses ────────────────────────────────────────────────────────
@dataclass
class PolPrediction:
    """
    Complete prediction result for a single CaneReading.

    confidence  ∈ [0.40, 0.99] — derived from inter-model agreement and
                                  residual standard deviation.
    uncertainty_lower/upper     — 95% prediction interval (±1.96σ).
    requires_lab_check          — True when confidence < 0.70 OR prediction
                                  is within 0.3% of a grade boundary.
    """
    truck_id:           str
    pol_pct:            float
    confidence:         float
    uncertainty_std:    float
    uncertainty_lower:  float
    uncertainty_upper:  float
    grade:              str
    xgb_prediction:     float
    ridge_prediction:   float
    image_prediction:   float
    modality_weights:   dict[str, float]
    inference_latency_ms: float
    timestamp:          datetime

    @property
    def is_high_confidence(self) -> bool:
        return self.confidence >= 0.80

    @property
    def requires_lab_check(self) -> bool:
        if self.confidence < 0.70:
            return True
        # Within 0.3% of any grade boundary → borderline grade
        for boundary in (14.0, 15.5, 17.0, 18.5):
            if abs(self.pol_pct - boundary) < 0.30:
                return True
        return False


@dataclass
class TrainingReport:
    mae:                     float
    rmse:                    float
    r2:                      float
    cv_mae_mean:             float
    cv_mae_std:              float
    xgb_mae:                 float
    ridge_mae:               float
    n_train:                 int
    n_test:                  int
    training_time_seconds:   float
    feature_importance_top10: dict[str, float] = field(default_factory=dict)


# ── Base model: XGBoost ───────────────────────────────────────────────────────
class XGBoostPolRegressor:
    """
    XGBoost regressor on 34 NIR+tabular features.

    Features are z-normalised via StandardScaler before fitting.
    StandardScaler improves convergence; XGBoost is scale-invariant but
    consistent scaling reduces numeric instability in SHAP computation.
    """

    def __init__(self) -> None:
        self.model = XGBRegressor(
            n_estimators=600,
            max_depth=6,
            learning_rate=0.04,
            subsample=0.8,
            colsample_bytree=0.8,
            reg_alpha=0.1,
            reg_lambda=1.0,
            min_child_weight=3,
            gamma=0.1,
            random_state=42,
            tree_method="hist",
            verbosity=0,
        )
        self.scaler: StandardScaler = StandardScaler()
        self.feature_names: list[str] = []
        self._is_fitted: bool = False

    def fit(self, X: np.ndarray, y: np.ndarray, feature_names: list[str]) -> None:
        self.feature_names = feature_names
        X_scaled = self.scaler.fit_transform(X)
        self.model.fit(X_scaled, y)
        self._is_fitted = True

    def predict(self, X: np.ndarray) -> np.ndarray:
        X_scaled = self.scaler.transform(X)
        return self.model.predict(X_scaled)

    def get_feature_importance(self) -> dict[str, float]:
        """Return feature importances sorted by gain (descending)."""
        if not self._is_fitted or not self.feature_names:
            return {}
        imps = self.model.feature_importances_
        return dict(
            sorted(
                zip(self.feature_names, imps.tolist()),
                key=lambda x: x[1],
                reverse=True,
            )
        )


# ── Base model: Ridge (tabular only) ─────────────────────────────────────────
class RidgePolRegressor:
    """
    Ridge regression on 22 tabular-only features.

    Provides a smooth, explainable linear baseline.
    Its predictions anchor the meta-learner when NIR data is anomalous.
    """

    def __init__(self) -> None:
        self.model = Ridge(alpha=1.0)
        self.scaler: StandardScaler = StandardScaler()
        self.feature_names: list[str] = []
        self._is_fitted: bool = False

    def fit(self, X: np.ndarray, y: np.ndarray, feature_names: list[str]) -> None:
        self.feature_names = feature_names
        X_scaled = self.scaler.fit_transform(X)
        self.model.fit(X_scaled, y)
        self._is_fitted = True

    def predict(self, X: np.ndarray) -> np.ndarray:
        X_scaled = self.scaler.transform(X)
        return self.model.predict(X_scaled)


# ── Base model: Image (weak modality) ────────────────────────────────────────
class ImagePolRegressor:
    """
    Ridge regression on the first 32 dims of the 512-dim image embedding.

    Strong regularisation (alpha=10.0) because image is the noisiest modality.
    Camera surface-quality signal is real but weak; alpha prevents overfitting
    to noise that would degrade the ensemble's calibration.
    """

    def __init__(self) -> None:
        self.model = Ridge(alpha=10.0)
        self._is_fitted: bool = False

    def fit(self, X: np.ndarray, y: np.ndarray) -> None:
        self.model.fit(X, y)
        self._is_fitted = True

    def predict(self, X: np.ndarray) -> np.ndarray:
        return self.model.predict(X)


# ── Meta-learner (Layer 2) ────────────────────────────────────────────────────
class StackingMetaLearner:
    """
    XGBoost meta-learner: combines [xgb_pred, ridge_pred, image_pred, tabular]
    into a single final Pol% estimate.

    Trained exclusively on out-of-fold predictions to prevent leakage.
    Modality weights are the normalised feature importances of the first
    3 inputs (the base-model predictions).
    """

    def __init__(self) -> None:
        self._meta = XGBRegressor(
            n_estimators=200,
            max_depth=4,
            learning_rate=0.05,
            random_state=42,
            verbosity=0,
        )
        self._modality_weights: dict[str, float] = {
            "xgb": 0.70, "ridge": 0.20, "image": 0.10
        }
        self._is_fitted: bool = False

    def fit(
        self,
        xgb_preds:   np.ndarray,   # (n_train,)
        ridge_preds: np.ndarray,
        image_preds: np.ndarray,
        tabular:     np.ndarray,   # (n_train, 22)
        y:           np.ndarray,
    ) -> None:
        meta_X = np.column_stack([xgb_preds, ridge_preds, image_preds, tabular])
        self._meta.fit(meta_X, y)
        self._is_fitted = True

        # Derive modality weights from XGB feature importances on meta inputs
        imps = self._meta.feature_importances_[:3]
        total = float(imps.sum()) + 1e-8
        self._modality_weights = {
            "xgb":   round(float(imps[0] / total), 4),
            "ridge": round(float(imps[1] / total), 4),
            "image": round(float(imps[2] / total), 4),
        }
        logger.info("Meta-learner modality weights", weights=self._modality_weights)

    def predict(
        self,
        xgb_pred:   float,
        ridge_pred: float,
        image_pred: float,
        tabular:    np.ndarray,
    ) -> float:
        meta_X = np.concatenate([[xgb_pred, ridge_pred, image_pred], tabular]).reshape(1, -1)
        return float(self._meta.predict(meta_X)[0])

    @property
    def modality_weights(self) -> dict[str, float]:
        return dict(self._modality_weights)


# ── Main ensemble orchestrator ────────────────────────────────────────────────
class CaneIQEnsemble:
    """
    Orchestrates the full two-stage stacking pipeline.

    train()   — chronological 80/20 split, 5-fold OOF meta-learner training
    predict() — <50ms per reading including feature extraction
    save()    — joblib serialise all 4 models
    load()    — deserialise and restore
    """

    def __init__(self) -> None:
        from app.ml.feature_engineering import FeatureEngineer

        self.xgb_model   = XGBoostPolRegressor()
        self.ridge_model  = RidgePolRegressor()
        self.image_model  = ImagePolRegressor()
        self.meta_learner = StackingMetaLearner()
        self._fe          = FeatureEngineer()
        self._residuals_std: float = 0.20
        self.version:        str   = MODEL_VERSION
        self._is_trained:    bool  = False

    # ── Training ──────────────────────────────────────────────────────────────
    def train(self, readings: list) -> TrainingReport:
        """
        Full two-stage stacking training pipeline.

        1. Feature extraction for all readings
        2. Chronological 80/20 train/test split
        3. 5-fold OOF base predictions for meta-learner (prevents leakage)
        4. Retrain base models on full train set for inference
        5. Train meta-learner on OOF predictions + tabular
        6. Evaluate ensemble on held-out test set
        7. ASSERT mae < 0.50 (hard gate); WARN if mae > 0.25

        Returns
        -------
        TrainingReport with all metrics and top-10 feature importances
        """
        t_start = time.perf_counter()
        logger.info("Starting CaneIQ ensemble training", n_readings=len(readings))

        # ── 1. Feature extraction ─────────────────────────────────────────────
        bundles = [self._fe.process_reading(r) for r in readings]
        X_xgb  = np.array([b.xgb_features       for b in bundles], dtype=np.float64)
        X_tab  = np.array([b.tabular_features    for b in bundles], dtype=np.float64)
        X_img  = np.array([b.image_features[:32] for b in bundles], dtype=np.float64)
        y      = np.array([r.pol_pct_actual       for r in readings], dtype=np.float64)

        feature_names_xgb = bundles[0].xgb_feature_names
        feature_names_tab = bundles[0].feature_names_tabular

        # ── 2. Chronological split ────────────────────────────────────────────
        n_total = len(readings)
        n_train = int(n_total * 0.80)
        n_test  = n_total - n_train

        X_xgb_tr, X_xgb_te = X_xgb[:n_train], X_xgb[n_train:]
        X_tab_tr,  X_tab_te  = X_tab[:n_train],  X_tab[n_train:]
        X_img_tr,  X_img_te  = X_img[:n_train],  X_img[n_train:]
        y_tr, y_te           = y[:n_train],       y[n_train:]

        # ── 3. 5-fold OOF predictions for meta-learner ────────────────────────
        kf = KFold(n_splits=5, shuffle=False)
        oof_xgb   = np.zeros(n_train)
        oof_ridge = np.zeros(n_train)
        oof_image = np.zeros(n_train)
        fold_maes: list[float] = []

        for fold, (tr_idx, val_idx) in enumerate(kf.split(X_xgb_tr)):
            # Train fold-level base models
            fold_xgb = XGBoostPolRegressor()
            fold_xgb.fit(X_xgb_tr[tr_idx], y_tr[tr_idx], feature_names_xgb)
            oof_xgb[val_idx] = fold_xgb.predict(X_xgb_tr[val_idx])

            fold_ridge = RidgePolRegressor()
            fold_ridge.fit(X_tab_tr[tr_idx], y_tr[tr_idx], feature_names_tab)
            oof_ridge[val_idx] = fold_ridge.predict(X_tab_tr[val_idx])

            fold_image = ImagePolRegressor()
            fold_image.fit(X_img_tr[tr_idx], y_tr[tr_idx])
            oof_image[val_idx] = fold_image.predict(X_img_tr[val_idx])

            fold_mae = float(np.mean(np.abs(oof_xgb[val_idx] - y_tr[val_idx])))
            fold_maes.append(fold_mae)
            logger.debug(f"  Fold {fold+1}/5 XGB OOF MAE: {fold_mae:.4f}")

        cv_mae_mean = float(np.mean(fold_maes))
        cv_mae_std  = float(np.std(fold_maes))

        # ── 4. Retrain base models on full training set ───────────────────────
        self.xgb_model.fit(X_xgb_tr, y_tr, feature_names_xgb)
        self.ridge_model.fit(X_tab_tr, y_tr, feature_names_tab)
        self.image_model.fit(X_img_tr, y_tr)

        # ── 5. Train meta-learner on OOF + tabular ────────────────────────────
        self.meta_learner.fit(oof_xgb, oof_ridge, oof_image, X_tab_tr, y_tr)

        # ── Compute train residuals std (for uncertainty calibration) ─────────
        tr_xgb   = self.xgb_model.predict(X_xgb_tr)
        tr_ridge  = self.ridge_model.predict(X_tab_tr)
        tr_image  = self.image_model.predict(X_img_tr)
        tr_preds  = np.array([
            self.meta_learner.predict(float(xp), float(rp), float(ip), tp)
            for xp, rp, ip, tp in zip(tr_xgb, tr_ridge, tr_image, X_tab_tr)
        ])
        self._residuals_std = max(float(np.std(y_tr - tr_preds)), 0.05)

        # Individual model MAE on train for diagnostics
        xgb_mae   = float(np.mean(np.abs(tr_xgb   - y_tr)))
        ridge_mae = float(np.mean(np.abs(tr_ridge  - y_tr)))

        # ── 6. Evaluate ensemble on test set ──────────────────────────────────
        te_xgb   = self.xgb_model.predict(X_xgb_te)
        te_ridge  = self.ridge_model.predict(X_tab_te)
        te_image  = self.image_model.predict(X_img_te)
        te_preds  = np.array([
            self.meta_learner.predict(float(xp), float(rp), float(ip), tp)
            for xp, rp, ip, tp in zip(te_xgb, te_ridge, te_image, X_tab_te)
        ])
        te_preds_clipped = np.clip(te_preds, 11.0, 23.0)

        mae  = float(np.mean(np.abs(te_preds_clipped - y_te)))
        rmse = float(np.sqrt(np.mean((te_preds_clipped - y_te) ** 2)))
        ss_r = float(np.sum((y_te - te_preds_clipped) ** 2))
        ss_t = float(np.sum((y_te - y_te.mean()) ** 2))
        r2   = 1.0 - (ss_r / ss_t) if ss_t > 0 else 0.0

        training_time = time.perf_counter() - t_start
        self._is_trained = True

        # ── 7. Quality gates ──────────────────────────────────────────────────
        assert mae < 0.50, (
            f"Training failed quality gate: MAE={mae:.4f} ≥ 0.50. "
            "Increase n_samples or fix feature engineering."
        )
        if mae > 0.25:
            logger.warning(
                "MAE above target",
                mae=round(mae, 4),
                target=0.25,
                suggestion="Increase --samples to ≥8000 for production use",
            )

        # Top-10 feature importances
        all_importances = self.xgb_model.get_feature_importance()
        top10 = dict(list(all_importances.items())[:10])

        report = TrainingReport(
            mae=round(mae, 4),
            rmse=round(rmse, 4),
            r2=round(r2, 4),
            cv_mae_mean=round(cv_mae_mean, 4),
            cv_mae_std=round(cv_mae_std, 4),
            xgb_mae=round(xgb_mae, 4),
            ridge_mae=round(ridge_mae, 4),
            n_train=n_train,
            n_test=n_test,
            training_time_seconds=round(training_time, 2),
            feature_importance_top10=top10,
        )
        logger.info(
            "Training complete",
            mae=report.mae,
            rmse=report.rmse,
            r2=report.r2,
            cv_mae=f"{cv_mae_mean:.4f}±{cv_mae_std:.4f}",
        )
        return report

    # ── Inference ─────────────────────────────────────────────────────────────
    def predict(self, reading) -> PolPrediction:
        """
        Run full inference pipeline for a single CaneReading.

        Pipeline (target: <50ms):
          1. Feature extraction (FeatureEngineer)
          2. XGB / Ridge / Image base predictions
          3. Meta-learner fusion
          4. Clip to physiological range [11, 23]
          5. Uncertainty = max(residuals_std×0.6, model_spread×0.5)
          6. Confidence = clip(1 − (unc/pol)×8, 0.40, 0.99) + 0.05 if spread<0.3
        """
        if not self._is_trained:
            raise RuntimeError("Ensemble not trained. Call train() or load() first.")

        t0 = time.perf_counter()

        bundle  = self._fe.process_reading(reading)
        X_xgb   = bundle.xgb_features.reshape(1, -1)
        X_tab   = bundle.tabular_features.reshape(1, -1)
        X_img   = bundle.image_features[:32].reshape(1, -1)

        xgb_pred   = float(self.xgb_model.predict(X_xgb)[0])
        ridge_pred = float(self.ridge_model.predict(X_tab)[0])
        image_pred = float(self.image_model.predict(X_img)[0])

        meta_raw = self.meta_learner.predict(
            xgb_pred, ridge_pred, image_pred, bundle.tabular_features
        )
        pol = float(np.clip(meta_raw, 11.0, 23.0))

        # ── Uncertainty calibration ───────────────────────────────────────────
        model_spread = float(np.std([xgb_pred, ridge_pred, image_pred]))
        uncertainty  = max(self._residuals_std * 0.6, model_spread * 0.5)

        # ── Confidence calibration ────────────────────────────────────────────
        confidence = float(np.clip(1.0 - (uncertainty / max(pol, 0.1)) * 8.0, 0.40, 0.99))
        if model_spread < 0.30:
            confidence = min(0.99, confidence + 0.05)

        latency_ms = (time.perf_counter() - t0) * 1000.0

        return PolPrediction(
            truck_id=reading.truck_id,
            pol_pct=round(pol, 4),
            confidence=round(confidence, 4),
            uncertainty_std=round(uncertainty, 4),
            uncertainty_lower=round(pol - 1.96 * uncertainty, 3),
            uncertainty_upper=round(pol + 1.96 * uncertainty, 3),
            grade=assign_grade(pol),
            xgb_prediction=round(xgb_pred, 4),
            ridge_prediction=round(ridge_pred, 4),
            image_prediction=round(image_pred, 4),
            modality_weights=self.meta_learner.modality_weights,
            inference_latency_ms=round(latency_ms, 2),
            timestamp=datetime.utcnow(),
        )

    # ── Persistence ───────────────────────────────────────────────────────────
    def save(self, path: str | Path) -> None:
        """Serialise all models to disk via joblib."""
        path = Path(path)
        path.mkdir(parents=True, exist_ok=True)
        payload = {
            "xgb_model":        self.xgb_model,
            "ridge_model":      self.ridge_model,
            "image_model":      self.image_model,
            "meta_learner":     self.meta_learner,
            "residuals_std":    self._residuals_std,
            "version":          self.version,
        }
        joblib.dump(payload, path / "ensemble_meta.pkl", compress=3)
        logger.info("Ensemble saved", path=str(path / "ensemble_meta.pkl"))

    def load(self, path: str | Path) -> None:
        """Deserialise and restore all models from disk."""
        path = Path(path)
        payload = joblib.load(path / "ensemble_meta.pkl")
        self.xgb_model      = payload["xgb_model"]
        self.ridge_model     = payload["ridge_model"]
        self.image_model     = payload["image_model"]
        self.meta_learner    = payload["meta_learner"]
        self._residuals_std  = payload["residuals_std"]
        self.version         = payload.get("version", MODEL_VERSION)
        self._is_trained     = True
        logger.info("Ensemble loaded", version=self.version, path=str(path))

    def load_or_train(self, path: str | Path, n_samples: int = 6000) -> None:
        """Load from disk if available; otherwise train from scratch."""
        path = Path(path)
        if (path / "ensemble_meta.pkl").exists():
            self.load(path)
        else:
            from app.ml.synthetic_data import SyntheticCaneDataGenerator
            gen = SyntheticCaneDataGenerator(seed=42)
            readings = gen.generate_batch(n=n_samples)
            self.train(readings)
            self.save(path)
