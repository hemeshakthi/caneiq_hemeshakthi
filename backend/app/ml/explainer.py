"""
SHAP explainer wrapper for CaneIQ ensemble model.

Provides:
  - Per-prediction SHAP waterfall values
  - Feature importance ranking
  - Natural-language recommendation generation based on SHAP
"""
from __future__ import annotations

from typing import Optional

import numpy as np
import pandas as pd


class CaneIQExplainer:
    """Wraps SHAP TreeExplainer for the CaneIQ ensemble."""

    def __init__(self, model, feature_names: list[str]):
        self._model = model          # fitted sklearn Pipeline
        self._feature_names = feature_names
        self._explainer = None

    def _get_explainer(self):
        """Lazy-init SHAP explainer."""
        if self._explainer is None:
            try:
                import shap
                # Use XGBoost sub-estimator for TreeExplainer (fastest)
                xgb_model = self._model.named_steps["ensemble"].estimators_[0]
                self._explainer = shap.TreeExplainer(xgb_model)
            except Exception as exc:
                raise RuntimeError(f"SHAP explainer init failed: {exc}") from exc
        return self._explainer

    def explain(self, features: dict, predicted_pol: float) -> Optional[dict]:
        """
        Compute SHAP values for a single prediction.

        Returns
        -------
        dict with:
            feature_names   : list[str]
            shap_values     : list[float]
            base_value      : float
            predicted_value : float
        """
        try:
            import shap

            explainer = self._get_explainer()
            scaler = self._model.named_steps["scaler"]

            row = {f: features.get(f, 0.0) for f in self._feature_names}
            X = pd.DataFrame([row])[self._feature_names]
            X_scaled = scaler.transform(X)

            sv = explainer.shap_values(X_scaled)
            if isinstance(sv, list):
                sv = sv[0]

            shap_vals = sv[0].tolist() if sv.ndim > 1 else sv.tolist()
            base = float(explainer.expected_value)
            if isinstance(base, (list, np.ndarray)):
                base = float(base[0])

            return {
                "feature_names": self._feature_names,
                "shap_values": [round(v, 5) for v in shap_vals],
                "base_value": round(base, 4),
                "predicted_value": round(predicted_pol, 3),
            }
        except Exception as exc:
            # Non-blocking — return None and log
            return None

    def top_features(self, shap_result: dict, n: int = 5) -> list[dict]:
        """Return top-N features by absolute SHAP value."""
        if not shap_result:
            return []
        pairs = list(zip(shap_result["feature_names"], shap_result["shap_values"]))
        pairs.sort(key=lambda x: abs(x[1]), reverse=True)
        return [{"feature": f, "shap_value": v} for f, v in pairs[:n]]

    def generate_recommendations(self, shap_result: dict, pol: float, grade: str) -> list[str]:
        """
        Generate human-readable, actionable recommendations from SHAP values.
        """
        if not shap_result:
            return []

        recs: list[str] = []
        top = self.top_features(shap_result, n=3)

        for item in top:
            feat = item["feature"]
            val = item["shap_value"]

            if "moisture" in feat and val < -0.2:
                recs.append(
                    "High moisture is reducing Pol% — consider field-to-mill time reduction."
                )
            elif "brix" in feat and val > 0.2:
                recs.append(
                    "Strong Brix signal — harvest timing is optimal for current variety."
                )
            elif "ssi" in feat and val < -0.1:
                recs.append(
                    "NIR sucrose index is low — verify sensor calibration or check sample freshness."
                )
            elif "fiber" in feat and val < -0.15:
                recs.append(
                    "Elevated fiber content is diluting Pol% — evaluate crushing efficiency."
                )
            elif "temp_deviation" in feat and val < -0.1:
                recs.append(
                    "Temperature deviation detected — store cane below 35°C to prevent sucrose inversion."
                )

        if grade in ("D", "R"):
            recs.append(
                f"Grade {grade} cane detected — consider agronomic review for this farmer/variety."
            )

        return recs[:4]  # max 4 recommendations
