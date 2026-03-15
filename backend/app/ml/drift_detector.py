"""
Data drift detector for CaneIQ ML pipeline.

Uses Population Stability Index (PSI) and Kolmogorov-Smirnov tests
to detect covariate and concept drift in incoming sensor data.

Triggers alerts when drift exceeds configurable thresholds.
"""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional

import numpy as np
from scipy import stats


# ── Thresholds ────────────────────────────────────────────────────────────────
PSI_THRESHOLD_WARN = 0.10     # PSI 0.1–0.2 → moderate drift
PSI_THRESHOLD_ALERT = 0.20    # PSI > 0.2 → significant drift
KS_P_THRESHOLD = 0.05         # p < 0.05 → statistically significant shift


@dataclass
class DriftReport:
    feature: str
    psi: float
    ks_statistic: float
    ks_p_value: float
    is_drifted: bool
    severity: str  # NONE, WARN, ALERT
    message: str


@dataclass
class DriftSummary:
    n_features_checked: int
    n_drifted: int
    overall_drifted: bool
    severity: str
    reports: list[DriftReport] = field(default_factory=list)


class DriftDetector:
    """
    Monitors feature distributions against a reference (training) window.

    Usage:
        detector = DriftDetector()
        detector.set_reference(reference_df)
        summary = detector.check(new_data_df)
    """

    def __init__(self, reference_window_size: int = 1000):
        self._reference: Optional[dict[str, np.ndarray]] = None
        self._reference_window_size = reference_window_size
        self._recent_buffer: list[dict] = []

    def set_reference(self, reference_data: dict[str, list[float]]) -> None:
        """Set the training/reference distribution."""
        self._reference = {
            feat: np.array(vals, dtype=np.float64)
            for feat, vals in reference_data.items()
            if vals
        }

    def add_sample(self, features: dict) -> None:
        """Add an inference sample to the rolling buffer."""
        self._recent_buffer.append({
            k: v for k, v in features.items()
            if isinstance(v, (int, float))
        })
        # Keep only the most recent N samples
        if len(self._recent_buffer) > self._reference_window_size:
            self._recent_buffer.pop(0)

    def check(self, new_data: Optional[dict[str, list[float]]] = None) -> DriftSummary:
        """
        Check for drift between reference and current data.

        Parameters
        ----------
        new_data : optional override; uses internal buffer if None
        """
        if self._reference is None:
            return DriftSummary(0, 0, False, "NONE", [])

        if new_data is None:
            if len(self._recent_buffer) < 30:
                return DriftSummary(0, 0, False, "NONE", [])
            new_data = self._buffer_to_dict()

        reports: list[DriftReport] = []

        for feat in self._reference:
            if feat not in new_data:
                continue

            ref = self._reference[feat]
            cur = np.array(new_data[feat], dtype=np.float64)

            if len(cur) < 10:
                continue

            psi = self._compute_psi(ref, cur)
            ks_stat, ks_p = stats.ks_2samp(ref, cur)

            if psi >= PSI_THRESHOLD_ALERT:
                severity = "ALERT"
                is_drifted = True
                msg = f"Significant drift in '{feat}': PSI={psi:.3f}"
            elif psi >= PSI_THRESHOLD_WARN or ks_p < KS_P_THRESHOLD:
                severity = "WARN"
                is_drifted = True
                msg = f"Moderate drift in '{feat}': PSI={psi:.3f}, KS p={ks_p:.4f}"
            else:
                severity = "NONE"
                is_drifted = False
                msg = f"No drift in '{feat}': PSI={psi:.3f}"

            reports.append(DriftReport(
                feature=feat,
                psi=round(psi, 4),
                ks_statistic=round(float(ks_stat), 4),
                ks_p_value=round(float(ks_p), 4),
                is_drifted=is_drifted,
                severity=severity,
                message=msg,
            ))

        n_drifted = sum(1 for r in reports if r.is_drifted)
        overall = n_drifted > 0
        max_severity = "NONE"
        if any(r.severity == "ALERT" for r in reports):
            max_severity = "ALERT"
        elif any(r.severity == "WARN" for r in reports):
            max_severity = "WARN"

        return DriftSummary(
            n_features_checked=len(reports),
            n_drifted=n_drifted,
            overall_drifted=overall,
            severity=max_severity,
            reports=reports,
        )

    # ── Helpers ───────────────────────────────────────────────────────────────
    @staticmethod
    def _compute_psi(reference: np.ndarray, current: np.ndarray, n_bins: int = 10) -> float:
        """
        Population Stability Index.
        PSI = Σ (actual% − expected%) × ln(actual% / expected%)
        """
        bins = np.percentile(reference, np.linspace(0, 100, n_bins + 1))
        bins = np.unique(bins)
        if len(bins) < 2:
            return 0.0

        ref_counts, _ = np.histogram(reference, bins=bins)
        cur_counts, _ = np.histogram(current, bins=bins)

        eps = 1e-8
        ref_pct = (ref_counts + eps) / (len(reference) + eps)
        cur_pct = (cur_counts + eps) / (len(current) + eps)

        psi = float(np.sum((cur_pct - ref_pct) * np.log(cur_pct / ref_pct)))
        return max(0.0, psi)

    def _buffer_to_dict(self) -> dict[str, list[float]]:
        if not self._recent_buffer:
            return {}
        keys = set().union(*[d.keys() for d in self._recent_buffer])
        return {
            k: [d[k] for d in self._recent_buffer if k in d]
            for k in keys
        }


# ── Singleton ─────────────────────────────────────────────────────────────────
_detector_instance: Optional[DriftDetector] = None


def get_drift_detector() -> DriftDetector:
    global _detector_instance
    if _detector_instance is None:
        _detector_instance = DriftDetector()
    return _detector_instance
