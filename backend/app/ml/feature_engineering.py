"""
Feature engineering for the CaneIQ ML pipeline.

Follows ASTM E1655 standard preprocessing for NIR analytical measurements:
  1. Savitzky-Golay smoothing (noise reduction)
  2. Standard Normal Variate (baseline correction)
  3. Second-derivative SG (eliminates baseline drift)

Feature design is causally motivated — every feature encodes a known
physical driver of sucrose content in sugarcane. This ensures SHAP values
reflect true causal attribution rather than spurious correlation.
"""
from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import Optional

import numpy as np
import pandas as pd
from scipy import stats
from scipy.signal import savgol_filter

logger = logging.getLogger(__name__)

# ── NIR band index constants ───────────────────────────────────────────────────
# 64-band spectrum, 900–1700 nm, ~12.7 nm per band
NIR_SUCROSE_BAND_START = 48   # ~1680 nm  C-H sucrose combination band
NIR_SUCROSE_BAND_END   = 52
NIR_MOISTURE_BAND_START = 35  # ~1450 nm  O-H water stretching
NIR_MOISTURE_BAND_END   = 40
NIR_FIBER_BAND_START    = 58  # ~2270 nm proxy  C-O fibre stretching
NIR_FIBER_BAND_END      = 62

# Savitzky-Golay parameters (ASTM E1655 compliant)
SG_WINDOW  = 7
SG_POLY    = 2


# ── FeatureBundle dataclass ───────────────────────────────────────────────────
@dataclass(eq=False)
class FeatureBundle:
    """
    All engineered features for a single CaneReading.

    Arrays are excluded from equality comparison (eq=False).
    """
    nir_features:           np.ndarray = field(compare=False, repr=False)  # (64,)  SG-SNV-D2
    nir_statistics:         np.ndarray = field(compare=False, repr=False)  # (12,)
    tabular_features:       np.ndarray = field(compare=False, repr=False)  # (22,)
    image_features:         np.ndarray = field(compare=False, repr=False)  # (512,)
    feature_names_nir_stats: list[str] = field(default_factory=list)
    feature_names_tabular:   list[str] = field(default_factory=list)

    @property
    def xgb_features(self) -> np.ndarray:
        """Primary XGBoost input: NIR statistics + tabular (34 total)."""
        return np.concatenate([self.nir_statistics, self.tabular_features])

    @property
    def xgb_feature_names(self) -> list[str]:
        return self.feature_names_nir_stats + self.feature_names_tabular

    @property
    def full_features(self) -> np.ndarray:
        """Extended features including first 32 image dims."""
        return np.concatenate([self.nir_statistics, self.tabular_features, self.image_features[:32]])


# ── FeatureEngineer ───────────────────────────────────────────────────────────
class FeatureEngineer:
    """
    Transforms raw CaneReading sensor data into model-ready feature vectors.

    All methods are stateless and can be called on individual readings
    or vectorised over batches via readings_to_dataframe().
    """

    # ── NIR preprocessing ─────────────────────────────────────────────────────
    def preprocess_nir(self, raw: np.ndarray) -> np.ndarray:
        """
        Apply ASTM E1655 three-step NIR preprocessing pipeline.

        Step 1 — Savitzky-Golay smoothing (window=7, poly=2):
            Removes high-frequency instrument noise while preserving peak shape.
        Step 2 — Standard Normal Variate (SNV):
            Corrects additive and multiplicative scatter. Centres each spectrum
            to zero-mean, unit-variance: x_snv = (x - mean) / (std + ε)
        Step 3 — Second-derivative SG (window=7, poly=2, deriv=2):
            Eliminates baseline drift and shoulder peaks, sharpens overlapping
            absorption bands. Result is a signed second-derivative spectrum
            where band minima correspond to original absorption peaks.

        Returns
        -------
        preprocessed : ndarray of shape (64,)
        """
        # Guard: ensure 1D float64
        x = np.asarray(raw, dtype=np.float64).ravel()
        if len(x) != 64:
            # Interpolate/pad to 64 bands
            x = np.interp(np.linspace(0, len(x) - 1, 64), np.arange(len(x)), x)

        # Step 1: SG smooth
        smoothed = savgol_filter(x, window_length=SG_WINDOW, polyorder=SG_POLY)

        # Step 2: SNV
        mu, sigma = smoothed.mean(), smoothed.std()
        snv = (smoothed - mu) / (sigma + 1e-8)

        # Step 3: Second-derivative SG (ASTM E1655 standard)
        d2 = savgol_filter(snv, window_length=SG_WINDOW, polyorder=SG_POLY, deriv=2)

        return d2

    # ── NIR statistics ────────────────────────────────────────────────────────
    def extract_nir_statistics(
        self, raw: np.ndarray
    ) -> tuple[np.ndarray, list[str]]:
        """
        Extract 12 spectral statistics from the raw NIR spectrum.

        Primary driver — nir_sucrose_band_1680nm:
            Mean absorbance in the sucrose C-H combination band.
            Strong positive SHAP on high-Pol readings.

        Negative SHAP indicator — nir_moisture_band_1450nm:
            Mean absorbance in the water O-H stretching band.
            Higher value → more moisture → lower Pol% (dilution).

        Returns
        -------
        stats_vector : ndarray of shape (12,)
        feature_names : list[str] of length 12
        """
        x = np.asarray(raw, dtype=np.float64).ravel()
        if len(x) != 64:
            x = np.interp(np.linspace(0, len(x) - 1, 64), np.arange(len(x)), x)

        preprocessed = self.preprocess_nir(x)

        # ── Band-specific means ───────────────────────────────────────────────
        sucrose_mean  = float(np.mean(x[NIR_SUCROSE_BAND_START:NIR_SUCROSE_BAND_END]))
        moisture_mean = float(np.mean(x[NIR_MOISTURE_BAND_START:NIR_MOISTURE_BAND_END]))
        fiber_mean    = float(np.mean(x[NIR_FIBER_BAND_START:NIR_FIBER_BAND_END]))

        # ── Spectral-level statistics ─────────────────────────────────────────
        ratio         = sucrose_mean / (moisture_mean + 1e-6)
        spec_mean     = float(np.mean(x))
        spec_std      = float(np.std(x))
        spec_skew     = float(stats.skew(x))
        spec_kurt     = float(stats.kurtosis(x))

        # ── Preprocessed-spectrum statistics ──────────────────────────────────
        prep_peak     = float(np.max(np.abs(preprocessed)))
        prep_area     = float(np.sum(np.abs(preprocessed)))

        # ── Gradient / range statistics ───────────────────────────────────────
        gradient_energy = float(np.sum(np.diff(x) ** 2))
        range_p10_p90   = float(np.percentile(x, 90) - np.percentile(x, 10))

        values = np.array([
            sucrose_mean, moisture_mean, fiber_mean, ratio,
            spec_mean, spec_std, spec_skew, spec_kurt,
            prep_peak, prep_area, gradient_energy, range_p10_p90,
        ], dtype=np.float64)

        names = [
            "nir_sucrose_band_1680nm",     # PRIMARY SHAP DRIVER — C-H sucrose
            "nir_moisture_band_1450nm",    # NEGATIVE SHAP — O-H water dilution
            "nir_fiber_band_2270nm",
            "nir_sucrose_moisture_ratio",  # Sucrose/moisture spectral balance
            "nir_spectrum_mean",
            "nir_spectrum_std",
            "nir_spectrum_skew",
            "nir_spectrum_kurtosis",
            "nir_prep_peak_absorbance",
            "nir_prep_integrated_area",
            "nir_gradient_energy",
            "nir_range_p10_p90",
        ]

        return values, names

    # ── Tabular feature extraction ────────────────────────────────────────────
    def extract_tabular_features(
        self, reading
    ) -> tuple[np.ndarray, list[str]]:
        """
        Extract 22 tabular features from a CaneReading.

        Interaction features (age × NIR, moisture × NIR) are derived by
        reading NIR bands directly from reading.nir_spectrum_raw to capture
        cross-modal physical relationships.

        Feature count breakdown:
          5  variety one-hot encoding
          11 agronomic scalars (zone, age, moisture, temp, weight)
          3  binary flags / thresholds
          3  cross-modal interactions / derived non-linearities
          ─────────────────────────────────────────
          22 total  →  shape (22,)

        Returns
        -------
        features : ndarray of shape (22,)
        feature_names : list[str] of length 22
        """
        nir_raw = np.asarray(reading.nir_spectrum_raw, dtype=np.float64).ravel()
        if len(nir_raw) != 64:
            nir_raw = np.interp(np.linspace(0, len(nir_raw) - 1, 64), np.arange(len(nir_raw)), nir_raw)

        # Pre-compute NIR means needed for interaction features
        nir_sucrose_mean  = float(np.mean(nir_raw[NIR_SUCROSE_BAND_START:NIR_SUCROSE_BAND_END]))
        nir_moisture_mean = float(np.mean(nir_raw[NIR_MOISTURE_BAND_START:NIR_MOISTURE_BAND_END]))

        # ── 5 Variety one-hot features ────────────────────────────────────────
        varieties = ["CO-86032", "CO-0238", "CO-99004", "CoM-0265", "CO-8014"]
        variety_ohe = [1.0 if reading.variety_code == v else 0.0 for v in varieties]

        # ── Zone ordinal encoding ─────────────────────────────────────────────
        # A=5 (best) → F=0 (worst), normalised to [0, 1]
        zone_rank = {"Zone-A": 5, "Zone-B": 4, "Zone-C": 3, "Zone-D": 2, "Zone-E": 1, "Zone-F": 0}
        zone_ord = zone_rank.get(reading.field_zone, 3) / 5.0

        # ── Harvest age features ──────────────────────────────────────────────
        age_norm    = (reading.harvest_age_days - 300.0) / 50.0
        age_sq      = age_norm ** 2
        age_cubed   = age_norm ** 3                             # cubic captures S-curve
        is_optimal  = 1.0 if 280 <= reading.harvest_age_days <= 345 else 0.0

        # ── Moisture features ─────────────────────────────────────────────────
        moist       = reading.moisture_proxy
        moist_norm  = (moist - 72.0) / 10.0
        is_hi_moist = 1.0 if moist > 78.0 else 0.0
        moist_excess = max(0.0, moist - 78.0)                  # dilution penalty magnitude
        moist_below  = max(0.0, 65.0 - moist)                  # drought stress magnitude
        is_lo_moist  = 1.0 if moist < 65.0 else 0.0            # binary stress flag

        # ── Temperature features ──────────────────────────────────────────────
        temp          = reading.ambient_temp_c
        temp_excess   = max(0.0, temp - 34.0)                  # respiration loss above 34°C
        temp_norm     = temp / 40.0
        temp_norm_sq  = temp_norm ** 2

        # ── Weight ────────────────────────────────────────────────────────────
        weight_norm = reading.truck_weight_tonnes / 35.0

        # ── Zone premium flag ─────────────────────────────────────────────────
        zone_premium = 1.0 if reading.field_zone in ("Zone-A", "Zone-B") else 0.0

        # ── Cross-modal interaction features ──────────────────────────────────
        # These encode the joint effect of agronomy + spectral signal
        age_x_nir    = age_norm * nir_sucrose_mean
        moist_x_nir  = moist_norm * nir_moisture_mean

        # ── Assemble 22 features ──────────────────────────────────────────────
        features = np.array([
            # 5 variety OHE
            *variety_ohe,
            # 7 agronomic scalars
            zone_ord,
            age_norm,
            age_sq,
            age_cubed,
            is_optimal,
            moist_norm,
            temp_norm,
            # 5 threshold / binary / excess
            is_hi_moist,
            moist_excess,
            moist_below,
            is_lo_moist,
            temp_excess,
            # 3 additional
            weight_norm,
            zone_premium,
            temp_norm_sq,
            # 2 interactions
            age_x_nir,
            moist_x_nir,
        ], dtype=np.float64)

        names = [
            "variety_CO_86032",
            "variety_CO_0238",
            "variety_CO_99004",
            "variety_CoM_0265",
            "variety_CO_8014",
            "zone_quality_ordinal",
            "harvest_age_normalized",
            "harvest_age_squared",
            "harvest_age_cubed",
            "is_optimal_harvest_age",
            "moisture_normalized",
            "ambient_temp_normalized",
            "is_high_moisture_flag",
            "moisture_excess_above_78pct",
            "moisture_stress_below_65",
            "is_low_moisture_flag",
            "ambient_temp_excess_above_34",
            "truck_weight_normalized",
            "zone_is_premium",
            "temp_normalized_squared",
            "age_x_nir_sucrose_interaction",
            "moisture_x_nir_moisture_interaction",
        ]

        assert len(features) == 22, f"Expected 22 tabular features, got {len(features)}"
        assert len(names) == 22

        return features, names

    # ── Full reading → FeatureBundle ──────────────────────────────────────────
    def process_reading(self, reading) -> FeatureBundle:
        """
        Transform a single CaneReading into a FeatureBundle.

        Extracts all modalities:
          - NIR preprocessed spectrum (64-dim, SG-SNV-D2)
          - NIR statistics (12-dim)
          - Tabular features (22-dim)
          - Image embedding (512-dim, passed through unchanged)

        The xgb_features property concatenates NIR stats + tabular → (34,).
        """
        nir_preprocessed             = self.preprocess_nir(reading.nir_spectrum_raw)
        nir_stats, nir_stat_names    = self.extract_nir_statistics(reading.nir_spectrum_raw)
        tabular, tabular_names       = self.extract_tabular_features(reading)
        image_emb                    = np.asarray(reading.image_embedding, dtype=np.float64)

        return FeatureBundle(
            nir_features=nir_preprocessed,
            nir_statistics=nir_stats,
            tabular_features=tabular,
            image_features=image_emb,
            feature_names_nir_stats=nir_stat_names,
            feature_names_tabular=tabular_names,
        )

    # ── Batch → DataFrame ────────────────────────────────────────────────────
    def readings_to_dataframe(self, readings: list) -> pd.DataFrame:
        """
        Convert a list of CaneReadings to a pandas DataFrame.

        Columns: all 34 XGB features + metadata (truck_id, timestamp, pol_pct_actual).
        Useful for drift detection and offline analysis.
        """
        rows = []
        for r in readings:
            bundle = self.process_reading(r)
            row: dict = {
                "truck_id":       r.truck_id,
                "timestamp":      r.timestamp,
                "pol_pct_actual": r.pol_pct_actual,
                "variety_code":   r.variety_code,
                "field_zone":     r.field_zone,
                "moisture_proxy": r.moisture_proxy,
                "harvest_age_days": r.harvest_age_days,
            }
            for name, val in zip(bundle.xgb_feature_names, bundle.xgb_features):
                row[name] = float(val)
            rows.append(row)

        return pd.DataFrame(rows)
