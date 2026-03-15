"""
SHAP-based explainability layer for the CaneIQ ensemble.

Uses shap.TreeExplainer on the XGBoost base model (Layer 1) because:
  - TreeExplainer is exact (not approximate) for tree models
  - XGB has the highest modality weight (~65-80%) and richest feature space
  - SHAP values on XGB features match the physically-motivated feature design

Human-readable feature display names and domain descriptions ensure
explanations are meaningful to mill operators (not just data scientists).

Output contract
───────────────
ExplanationResult.template_explanation — one-sentence plain-English summary
ExplanationResult.waterfall_items      — 12 highest-|SHAP| features
ExplanationResult.top_positive_factors — 5 features that raised Pol%
ExplanationResult.top_negative_factors — 5 features that lowered Pol%

Reference: Lundberg & Lee (2017) "A Unified Approach to Interpreting Model Predictions"
"""
from __future__ import annotations

import logging
from dataclasses import dataclass, field

import numpy as np

logger = logging.getLogger(__name__)

# ── Human-readable display names (34 XGB features = 12 NIR + 22 tabular) ─────
FEATURE_DISPLAY_NAMES: dict[str, str] = {
    # NIR statistics
    "nir_sucrose_band_1680nm":          "NIR Sucrose Signal (1680 nm)",
    "nir_moisture_band_1450nm":         "NIR Moisture Signal (1450 nm)",
    "nir_fiber_band_2270nm":            "NIR Fibre Signal (2270 nm)",
    "nir_sucrose_moisture_ratio":       "Sucrose/Moisture NIR Ratio",
    "nir_spectrum_mean":                "NIR Mean Absorbance",
    "nir_spectrum_std":                 "NIR Absorbance Variability",
    "nir_spectrum_skew":                "NIR Spectral Skewness",
    "nir_spectrum_kurtosis":            "NIR Spectral Kurtosis",
    "nir_prep_peak_absorbance":         "NIR Preprocessed Peak",
    "nir_prep_integrated_area":         "NIR Preprocessed Area",
    "nir_gradient_energy":              "NIR Gradient Energy",
    "nir_range_p10_p90":                "NIR 10th–90th Percentile Range",
    # Tabular — variety
    "variety_CO_86032":                 "Variety CO-86032 (Baseline)",
    "variety_CO_0238":                  "Variety CO-0238 (+1.8% Pol)",
    "variety_CO_99004":                 "Variety CO-99004 (+0.5% Pol)",
    "variety_CoM_0265":                 "Variety CoM-0265 (+0.2% Pol)",
    "variety_CO_8014":                  "Variety CO-8014 (−1.2% Pol)",
    # Tabular — zone / age
    "zone_quality_ordinal":             "Field Zone Quality",
    "harvest_age_normalized":           "Harvest Age",
    "harvest_age_squared":              "Harvest Age (Quadratic)",
    "harvest_age_cubed":                "Harvest Age (Cubic)",
    "is_optimal_harvest_age":           "Optimal Harvest Age Window",
    # Tabular — moisture
    "moisture_normalized":              "Moisture Content",
    "ambient_temp_normalized":          "Ambient Temperature",
    "is_high_moisture_flag":            "High Moisture Flag (>78%)",
    "moisture_excess_above_78pct":      "Excess Moisture (>78%)",
    "moisture_stress_below_65":         "Drought Stress (<65%)",
    "is_low_moisture_flag":             "Low Moisture Flag (<65%)",
    # Tabular — temperature / weight / zone
    "ambient_temp_excess_above_34":     "Heat Stress Intensity (>34°C)",
    "truck_weight_normalized":          "Truck Weight",
    "zone_is_premium":                  "Premium Zone (A or B)",
    "temp_normalized_squared":          "Temperature (Quadratic)",
    # Tabular — interactions
    "age_x_nir_sucrose_interaction":    "Age × NIR Sucrose (Interaction)",
    "moisture_x_nir_moisture_interaction": "Moisture × NIR Moisture (Interaction)",
}

# ── Domain-expert descriptions ────────────────────────────────────────────────
FEATURE_DESCRIPTIONS: dict[str, str] = {
    "nir_sucrose_band_1680nm":
        "Absorbance at ~1680 nm — C-H combination band in sucrose molecules. "
        "Primary NIR indicator of sucrose concentration.",
    "nir_moisture_band_1450nm":
        "Absorbance at ~1450 nm — O-H stretching, indicating free water content. "
        "High signal dilutes sucrose concentration.",
    "nir_sucrose_moisture_ratio":
        "Spectral ratio of sucrose-to-moisture bands. Correlated with Pol% "
        "independent of overall absorbance level.",
    "harvest_age_normalized":
        "Days since planting normalised to range [−1.2, 2.0]. "
        "Optimal sucrose at 310–340 days; immature (<280d) or over-mature (>365d) penalised.",
    "moisture_excess_above_78pct":
        "Moisture above 78% actively dilutes sucrose concentration. "
        "Each 1% excess moisture reduces Pol by ~0.18%.",
    "moisture_stress_below_65":
        "Cane under drought stress (<65% moisture) has impaired photosynthesis "
        "and reduced sucrose accumulation.",
    "zone_quality_ordinal":
        "Field zone quality rank (Zone-A best = 1.0, Zone-F worst = 0.0). "
        "Encodes soil quality, irrigation access, and drainage.",
    "is_optimal_harvest_age":
        "Binary: 1 if harvest age is in the 280–345-day sweet spot. "
        "Sucrose peaks in this window before respiration losses dominate.",
    "ambient_temp_excess_above_34":
        "Temperature excess above 34°C. Sucrose is consumed by respiration "
        "at a rate of ~0.30% Pol per degree excess.",
    "variety_CO_0238":
        "High-sucrose variety (+1.8% Pol offset vs baseline CO-86032). "
        "Photoperiod-sensitive, best in Zone-A/B.",
    "variety_CO_8014":
        "Lower-sucrose variety (−1.2% Pol offset). "
        "Early maturity but lower peak Pol%.",
    "age_x_nir_sucrose_interaction":
        "Interaction: does the NIR sucrose signal agree with agronomic expectations "
        "at the current harvest age? Disagreement signals potential sensor drift.",
    "moisture_x_nir_moisture_interaction":
        "Interaction: cross-validates physical moisture vs NIR-measured moisture. "
        "Large values indicate moisture stress with spectral confirmation.",
}


# ── Result dataclasses ────────────────────────────────────────────────────────
@dataclass
class SHAPWaterfallItem:
    feature_name: str
    display_name: str
    shap_value:   float
    feature_value: float
    description:  str
    direction:    str   # "positive" | "negative" | "neutral"


@dataclass
class ExplanationResult:
    shap_values:           np.ndarray  = field(compare=False, repr=False)
    base_value:            float       = 0.0
    waterfall_items:       list[SHAPWaterfallItem] = field(default_factory=list)
    top_positive_factors:  list[SHAPWaterfallItem] = field(default_factory=list)
    top_negative_factors:  list[SHAPWaterfallItem] = field(default_factory=list)
    template_explanation:  str         = ""


# ── Explainer ─────────────────────────────────────────────────────────────────
class CaneIQExplainer:
    """
    Wraps shap.TreeExplainer for the CaneIQ XGBoost base model.

    Initialisation requires a trained CaneIQEnsemble so that both the
    fitted model and its feature names are available.

    Usage
    -----
    explainer = CaneIQExplainer(ensemble)
    result = explainer.explain(reading, prediction)
    print(result.template_explanation)
    for item in result.waterfall_items[:5]:
        print(f"{item.display_name}: {item.shap_value:+.3f}")
    """

    def __init__(self, ensemble) -> None:
        """
        Parameters
        ----------
        ensemble : CaneIQEnsemble — must be trained (or loaded)
        """
        try:
            import shap
            # Use the XGBRegressor directly (post-scaling input)
            self._explainer     = shap.TreeExplainer(ensemble.xgb_model.model)
            self._base_value    = float(self._explainer.expected_value)
            self._feature_names = ensemble.xgb_model.feature_names
            self._scaler        = ensemble.xgb_model.scaler
            self._fe            = ensemble._fe
            logger.info(
                "SHAP TreeExplainer initialised",
                base_value=round(self._base_value, 3),
                n_features=len(self._feature_names),
            )
        except ImportError:
            raise RuntimeError("shap package not installed. Run: pip install shap")
        except Exception as exc:
            raise RuntimeError(f"SHAP explainer init failed: {exc}") from exc

    def explain(self, reading, prediction) -> ExplanationResult:
        """
        Compute SHAP waterfall explanation for a single prediction.

        Returns an ExplanationResult with the 12 highest-|SHAP| features
        as SHAPWaterfallItems, plus a plain-English template explanation.

        Falls back to _fallback_explanation() on any SHAP computation error.
        """
        try:
            bundle = self._fe.process_reading(reading)
            X_raw  = bundle.xgb_features.reshape(1, -1)
            X_sc   = self._scaler.transform(X_raw)

            sv = self._explainer.shap_values(X_sc)
            if sv.ndim > 1:
                sv = sv[0]      # first (only) sample

            shap_vals     = sv.tolist()
            feature_vals  = bundle.xgb_features.tolist()

            # ── Build SHAPWaterfallItems for all 34 features ──────────────────
            all_items: list[SHAPWaterfallItem] = []
            for fname, sv_val, fv in zip(self._feature_names, shap_vals, feature_vals):
                direction = (
                    "positive" if sv_val > 0.01
                    else "negative" if sv_val < -0.01
                    else "neutral"
                )
                all_items.append(SHAPWaterfallItem(
                    feature_name  = fname,
                    display_name  = FEATURE_DISPLAY_NAMES.get(fname, fname),
                    shap_value    = round(float(sv_val), 5),
                    feature_value = round(float(fv), 4),
                    description   = FEATURE_DESCRIPTIONS.get(fname, ""),
                    direction     = direction,
                ))

            # ── Sort by |SHAP| descending ─────────────────────────────────────
            all_items.sort(key=lambda x: abs(x.shap_value), reverse=True)
            waterfall = all_items[:12]

            pos_items = [i for i in all_items if i.shap_value > 0][:5]
            neg_items = [i for i in all_items if i.shap_value < 0][:5]

            # ── Template explanation ──────────────────────────────────────────
            top_pos = pos_items[0] if pos_items else None
            top_neg = neg_items[0] if neg_items else None
            pol     = prediction.pol_pct
            grade   = prediction.grade
            conf    = prediction.confidence
            lo      = prediction.uncertainty_lower
            hi      = prediction.uncertainty_upper
            tid     = reading.truck_id

            if top_pos and top_neg:
                explanation = (
                    f"Truck {tid} estimated at {pol:.1f}% Pol ({grade}). "
                    f"Primary driver: {top_pos.display_name} "
                    f"(+{top_pos.shap_value:.2f}). "
                    f"Main limiting factor: {top_neg.display_name} "
                    f"({top_neg.shap_value:.2f}). "
                    f"Confidence: {conf*100:.0f}%. "
                    f"Range: {lo:.1f}–{hi:.1f}%."
                )
            elif top_pos:
                explanation = (
                    f"Truck {tid} estimated at {pol:.1f}% Pol ({grade}). "
                    f"Primary driver: {top_pos.display_name} (+{top_pos.shap_value:.2f}). "
                    f"Confidence: {conf*100:.0f}%. Range: {lo:.1f}–{hi:.1f}%."
                )
            else:
                explanation = (
                    f"Truck {tid} estimated at {pol:.1f}% Pol ({grade}). "
                    f"Confidence: {conf*100:.0f}%. Range: {lo:.1f}–{hi:.1f}%."
                )

            return ExplanationResult(
                shap_values=np.array(shap_vals, dtype=np.float32),
                base_value=round(self._base_value, 4),
                waterfall_items=waterfall,
                top_positive_factors=pos_items,
                top_negative_factors=neg_items,
                template_explanation=explanation,
            )

        except Exception as exc:
            logger.warning("SHAP computation failed — using fallback", error=str(exc))
            return self._fallback_explanation(reading, prediction)

    def _fallback_explanation(self, reading, prediction) -> ExplanationResult:
        """
        Rule-based fallback when SHAP computation fails.
        Provides a minimal explanation from known physical relationships.
        """
        pol   = prediction.pol_pct
        grade = prediction.grade
        conf  = prediction.confidence
        tid   = reading.truck_id

        reasons: list[str] = []
        if reading.moisture_proxy > 78:
            reasons.append(f"high moisture ({reading.moisture_proxy:.1f}%)")
        if reading.ambient_temp_c > 34:
            reasons.append(f"heat stress ({reading.ambient_temp_c:.1f}°C)")
        if reading.harvest_age_days < 280:
            reasons.append(f"immature cane ({reading.harvest_age_days}d)")
        if reading.harvest_age_days > 365:
            reasons.append(f"over-mature cane ({reading.harvest_age_days}d)")

        reason_str = "; ".join(reasons) if reasons else "agronomic conditions"
        explanation = (
            f"Truck {tid} estimated at {pol:.1f}% Pol ({grade}) "
            f"due to {reason_str}. Confidence: {conf*100:.0f}%."
        )

        return ExplanationResult(
            shap_values=np.zeros(len(self._feature_names) if self._feature_names else 34, dtype=np.float32),
            base_value=0.0,
            waterfall_items=[],
            top_positive_factors=[],
            top_negative_factors=[],
            template_explanation=explanation,
        )
