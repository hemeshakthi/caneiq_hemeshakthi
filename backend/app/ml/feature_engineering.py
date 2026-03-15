"""
Feature engineering for sugarcane ML pipeline.

Transforms raw sensor readings into model-ready feature vectors:
  - NIR band-ratio indices (analogous to NDVI for sugar)
  - Derived sugar-quality indicators
  - Statistical moments of NIR spectrum
  - Interaction features
"""
from __future__ import annotations

import numpy as np
import pandas as pd
from typing import List, Optional


# NIR wavelength index helpers (128 points, 900–1700 nm → 6.25 nm/step)
def _wl_to_idx(wavelength_nm: float) -> int:
    """Convert wavelength in nm to array index (0-127)."""
    return int(round((wavelength_nm - 900) / (1700 - 900) * 127))


# Key wavelength indices
IDX_1000 = _wl_to_idx(1000)   # Sucrose combination band
IDX_1100 = _wl_to_idx(1100)
IDX_1200 = _wl_to_idx(1200)
IDX_1350 = _wl_to_idx(1350)   # CH stretching
IDX_1450 = _wl_to_idx(1450)   # Water + sucrose
IDX_1550 = _wl_to_idx(1550)
IDX_1650 = _wl_to_idx(1650)
IDX_1700 = _wl_to_idx(1700)


def compute_nir_indices(spectrum: np.ndarray) -> dict:
    """
    Compute spectral indices from NIR absorbance spectrum.

    Based on published sucrose NIR indices:
    - SSI (Sucrose Spectral Index): A(1000) / A(1100)
    - MCI (Moisture Content Index): A(1450) / A(1200)
    - FCI (Fiber Content Index): A(1650) / A(1550)
    - SCI (Sugar/Cellulose ratio): (A(1000) - A(1650)) / (A(1000) + A(1650))
    """
    eps = 1e-8  # prevent div-by-zero
    a = spectrum  # absorbance values

    return {
        "ssi": float(a[IDX_1000] / (a[IDX_1100] + eps)),
        "mci": float(a[IDX_1450] / (a[IDX_1200] + eps)),
        "fci": float(a[IDX_1650] / (a[IDX_1550] + eps)),
        "sci": float((a[IDX_1000] - a[IDX_1650]) / (a[IDX_1000] + a[IDX_1650] + eps)),
        "nir_mean": float(np.mean(a)),
        "nir_std": float(np.std(a)),
        "nir_skew": float(_skew(a)),
        "nir_kurtosis": float(_kurtosis(a)),
        "nir_area_900_1100": float(np.trapz(a[:IDX_1100])),
        "nir_area_1100_1400": float(np.trapz(a[IDX_1100:IDX_1350])),
        "nir_area_1400_1700": float(np.trapz(a[IDX_1350:])),
        "nir_peak_wavelength": float(900 + np.argmax(a) * (1700 - 900) / 127),
    }


def _skew(x: np.ndarray) -> float:
    mean = np.mean(x)
    std = np.std(x)
    if std < 1e-10:
        return 0.0
    return float(np.mean(((x - mean) / std) ** 3))


def _kurtosis(x: np.ndarray) -> float:
    mean = np.mean(x)
    std = np.std(x)
    if std < 1e-10:
        return 0.0
    return float(np.mean(((x - mean) / std) ** 4) - 3)


def engineer_features(raw: dict) -> dict:
    """
    Transform a single raw sensor reading into model features.

    Parameters
    ----------
    raw : dict with keys: brix, moisture, fiber_percentage, weight_tonnes,
          temperature, nir_spectrum (list[float]), variety (optional)

    Returns
    -------
    dict of engineered features
    """
    features: dict = {}

    # ── Physical measurements ─────────────────────────────────────────────────
    features["brix"] = float(raw.get("brix") or 0.0)
    features["moisture"] = float(raw.get("moisture") or 75.0)
    features["fiber_percentage"] = float(raw.get("fiber_percentage") or 13.0)
    features["weight_tonnes"] = float(raw.get("weight_tonnes") or 25.0)
    features["temperature"] = float(raw.get("temperature") or 32.0)

    # ── Derived ───────────────────────────────────────────────────────────────
    brix = features["brix"]
    moisture = features["moisture"]
    fiber = features["fiber_percentage"]

    # Purity coefficient proxy
    features["purity_proxy"] = brix / (100.0 - moisture + 1e-8) * 100

    # Dry matter content
    features["dry_matter"] = 100.0 - moisture

    # Brix/fiber ratio
    features["brix_fiber_ratio"] = brix / (fiber + 1e-8)

    # Temperature deviation from 32°C optimum
    features["temp_deviation"] = abs(features["temperature"] - 32.0)

    # ── NIR spectral features ─────────────────────────────────────────────────
    nir = raw.get("nir_spectrum")
    if nir is not None and len(nir) >= 64:
        spectrum = np.array(nir, dtype=np.float32)
        # Ensure 128-point spectrum via interpolation if needed
        if len(spectrum) != 128:
            spectrum = np.interp(
                np.linspace(0, len(spectrum) - 1, 128),
                np.arange(len(spectrum)),
                spectrum,
            )
        nir_features = compute_nir_indices(spectrum)
        features.update(nir_features)

        # First-derivative (reduce baseline effects)
        d1 = np.diff(spectrum)
        features["nir_d1_mean"] = float(np.mean(d1))
        features["nir_d1_std"] = float(np.std(d1))

    # ── Variety encoding ──────────────────────────────────────────────────────
    known_varieties = ["Co-86032", "Co-0238", "CoC-671", "CoG-93076", "CoA-92081"]
    variety = raw.get("variety", "Unknown")
    for v in known_varieties:
        features[f"variety_{v.replace('-', '_')}"] = 1.0 if variety == v else 0.0

    return features


def features_to_dataframe(samples: List[dict]) -> pd.DataFrame:
    """Convert list of raw sensor dicts to engineered feature DataFrame."""
    return pd.DataFrame([engineer_features(s) for s in samples]).fillna(0.0)


def get_feature_names(sample: dict) -> List[str]:
    """Return ordered feature names for a sample."""
    return list(engineer_features(sample).keys())
