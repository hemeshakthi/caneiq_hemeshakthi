"""
Synthetic sugarcane sensor data generator.

Generates realistic multi-variate sensor readings for:
  - NIR spectroscopy (128-point spectra across 900–1700 nm)
  - Brix refractometry
  - Pol% (sucrose content) — ground truth
  - Moisture, fiber, weight, temperature
  - Variety labels

Used for:
  1. Initial model training (no physical sensor required)
  2. Unit tests
  3. Demo simulation
"""
from __future__ import annotations

import numpy as np
import pandas as pd
from typing import Tuple

# ── Sugarcane variety profiles ────────────────────────────────────────────────
VARIETIES: dict[str, dict] = {
    "Co-86032": {"pol_mean": 16.5, "pol_std": 1.2, "brix_offset": 2.1, "fiber_mean": 12.5},
    "Co-0238":  {"pol_mean": 15.8, "pol_std": 1.4, "brix_offset": 2.3, "fiber_mean": 13.1},
    "CoC-671":  {"pol_mean": 17.2, "pol_std": 0.9, "brix_offset": 1.9, "fiber_mean": 11.8},
    "CoG-93076":{"pol_mean": 14.9, "pol_std": 1.6, "brix_offset": 2.5, "fiber_mean": 14.2},
    "CoA-92081":{"pol_mean": 16.0, "pol_std": 1.1, "brix_offset": 2.0, "fiber_mean": 12.9},
    "Unknown":  {"pol_mean": 15.5, "pol_std": 1.8, "brix_offset": 2.2, "fiber_mean": 13.0},
}

NIR_WAVELENGTHS = np.linspace(900, 1700, 128)  # nm
GRADE_THRESHOLDS = {
    "A": (17.0, float("inf")),
    "B": (15.5, 17.0),
    "C": (13.5, 15.5),
    "D": (11.0, 13.5),
    "R": (0.0, 11.0),
}


def pol_to_grade(pol: float) -> str:
    """Assign grade class from Pol% value."""
    for grade, (lo, hi) in GRADE_THRESHOLDS.items():
        if lo <= pol < hi:
            return grade
    return "R"


def _generate_nir_spectrum(pol: float, brix: float, moisture: float, noise_scale: float = 0.01) -> np.ndarray:
    """
    Simulate NIR absorbance spectrum.

    Sucrose absorbs strongly near 1000 nm and 1450 nm.
    Water absorbs at 1450 nm and 1940 nm (clipped here to 1700 nm).
    """
    wl = NIR_WAVELENGTHS

    # Sucrose peaks
    sucrose_band1 = pol * 0.008 * np.exp(-0.5 * ((wl - 1000) / 40) ** 2)
    sucrose_band2 = pol * 0.005 * np.exp(-0.5 * ((wl - 1450) / 60) ** 2)

    # Water band
    water_band = moisture * 0.003 * np.exp(-0.5 * ((wl - 1450) / 80) ** 2)

    # Brix baseline
    brix_baseline = brix * 0.002 * (1 + 0.001 * (wl - 900))

    # Noise
    noise = np.random.normal(0, noise_scale, size=len(wl))

    spectrum = sucrose_band1 + sucrose_band2 + water_band + brix_baseline + noise
    return np.clip(spectrum, 0, 5.0)


def generate_sample(
    variety: str | None = None,
    rng: np.random.Generator | None = None,
) -> dict:
    """Generate a single synthetic sensor reading."""
    rng = rng or np.random.default_rng()

    if variety is None or variety not in VARIETIES:
        variety = rng.choice(list(VARIETIES.keys()))

    profile = VARIETIES[variety]

    # Ground-truth Pol%
    pol = float(rng.normal(profile["pol_mean"], profile["pol_std"]))
    pol = float(np.clip(pol, 8.0, 22.0))

    # Correlated Brix (Brix ~ Pol + offset + noise)
    brix = pol + profile["brix_offset"] + float(rng.normal(0, 0.3))
    brix = float(np.clip(brix, 10.0, 28.0))

    # Moisture (negatively correlated with Pol)
    moisture = float(rng.normal(75.0 - pol * 0.8, 2.5))
    moisture = float(np.clip(moisture, 55.0, 88.0))

    # Fiber
    fiber = float(rng.normal(profile["fiber_mean"], 0.8))
    fiber = float(np.clip(fiber, 8.0, 20.0))

    # Weight
    weight = float(rng.normal(25.0, 5.0))
    weight = float(np.clip(weight, 5.0, 50.0))

    # Temperature
    temperature = float(rng.normal(32.0, 4.0))
    temperature = float(np.clip(temperature, 15.0, 50.0))

    # NIR spectrum
    nir = _generate_nir_spectrum(pol, brix, moisture)

    return {
        "variety": variety,
        "brix": round(brix, 3),
        "pol_percentage": round(pol, 3),
        "moisture": round(moisture, 2),
        "fiber_percentage": round(fiber, 2),
        "weight_tonnes": round(weight, 2),
        "temperature": round(temperature, 1),
        "nir_spectrum": nir.tolist(),
        "grade": pol_to_grade(pol),
    }


def generate_dataset(
    n_samples: int = 5000,
    seed: int = 42,
    add_drift: bool = False,
) -> Tuple[pd.DataFrame, pd.Series]:
    """
    Generate a labelled dataset for model training.

    Returns
    -------
    X : DataFrame of features (without pol_percentage, grade)
    y : Series of Pol% values
    """
    rng = np.random.default_rng(seed)
    records = []

    for i in range(n_samples):
        sample = generate_sample(rng=rng)

        # Inject concept drift in last 10% if requested
        if add_drift and i > n_samples * 0.9:
            sample["pol_percentage"] += float(rng.normal(1.5, 0.3))

        records.append(sample)

    df = pd.DataFrame(records)

    # Expand NIR spectrum into individual columns
    nir_cols = [f"nir_{i}" for i in range(128)]
    nir_df = pd.DataFrame(df["nir_spectrum"].tolist(), columns=nir_cols)
    df = pd.concat([df.drop(columns=["nir_spectrum", "grade", "pol_percentage"]), nir_df], axis=1)

    # One-hot encode variety
    df = pd.get_dummies(df, columns=["variety"], prefix="variety")

    y = pd.Series(
        [r["pol_percentage"] for r in records],
        name="pol_percentage",
    )

    return df, y


def generate_batch_for_inference(n: int = 1, seed: int | None = None) -> list[dict]:
    """Generate N samples ready for inference (with nir_spectrum as list)."""
    rng = np.random.default_rng(seed)
    return [generate_sample(rng=rng) for _ in range(n)]
