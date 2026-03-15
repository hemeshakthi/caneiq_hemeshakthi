"""
Data drift detector for the CaneIQ ML pipeline.

Two complementary statistical tests are run on five key features:
  nir_sucrose_band_1680nm       — primary Pol% predictor
  nir_moisture_band_1450nm      — main negative SHAP driver
  moisture_proxy                — raw tabular moisture
  harvest_age_normalized        — non-linear age feature
  nir_sucrose_moisture_ratio    — ratio feature (sensitive to calibration drift)

Population Stability Index (PSI)
─────────────────────────────────
  PSI = Σ (actual_pct − expected_pct) × ln(actual_pct / expected_pct)
  < 0.10 : stable             → no action
  0.10–0.20 : monitor         → schedule sensor check
  > 0.20 : recalibrate        → pause grading, run lab reference check

Kolmogorov–Smirnov Two-Sample Test
────────────────────────────────────
  p < 0.05 : warning (distribution shifted)
  p < 0.01 : critical (significant shift)

Reference: Gómez et al. (2020) NIR sensor drift characterisation for sugarcane.
"""
from __future__ import annotations

import logging
from dataclasses import dataclass, field
from datetime import datetime
from typing import Optional

import numpy as np
import pandas as pd
from scipy import stats

logger = logging.getLogger(__name__)

# Features monitored for drift (match DataFrame column names from readings_to_dataframe)
MONITORED_FEATURES = [
    "nir_sucrose_band_1680nm",
    "nir_moisture_band_1450nm",
    "moisture_proxy",
    "harvest_age_normalized",
    "nir_sucrose_moisture_ratio",
]

# PSI thresholds
PSI_STABLE   = 0.10
PSI_WARNING  = 0.20


# ── Result dataclasses ────────────────────────────────────────────────────────
@dataclass
class KSTestResult:
    """Result of a Kolmogorov–Smirnov two-sample test on one feature."""
    feature:        str
    statistic:      float
    p_value:        float
    drift_detected: bool  = False   # p < 0.05
    severity:       str   = "none"  # "none" | "warning" | "critical"

    def __post_init__(self) -> None:
        self.drift_detected = self.p_value < 0.05
        if self.p_value < 0.01:
            self.severity = "critical"
        elif self.p_value < 0.05:
            self.severity = "warning"
        else:
            self.severity = "none"


@dataclass
class DriftReport:
    """Aggregated drift analysis result for a monitoring window."""
    timestamp:           datetime
    psi_scores:          dict[str, float]
    ks_results:          dict[str, KSTestResult]
    overall_drift_score: float          # mean of psi_scores values
    drift_detected:      bool           # overall_drift_score > PSI_STABLE
    affected_features:   list[str]      # features where psi > PSI_STABLE
    recommended_action:  str
    severity:            str            # "none" | "warning" | "critical"


@dataclass
class SensorHealthReport:
    """NIR spectrometer and camera health assessment."""
    nir_health:     str              # "healthy" | "degraded" | "failed"
    camera_health:  str
    overall_status: str              # "healthy" | "degraded" | "critical"
    warnings:       list[str] = field(default_factory=list)


# ── Statistical functions ─────────────────────────────────────────────────────
def compute_psi(
    baseline: np.ndarray,
    current:  np.ndarray,
    buckets:  int = 10,
) -> float:
    """
    Population Stability Index — measures distributional shift.

    PSI = Σ (actual_pct − expected_pct) × ln(actual_pct / expected_pct)

    Interpretation:
      PSI < 0.10  — stable, no action needed
      0.10–0.20  — monitor, schedule sensor calibration check
      > 0.20     — significant shift, recalibrate sensor before grading

    Bucketing uses percentile boundaries from the baseline (reference)
    distribution to ensure fair comparison on non-uniform distributions.

    Parameters
    ----------
    baseline : ndarray — training / reference window data
    current  : ndarray — recent production window data
    buckets  : int — number of percentile buckets (default 10)

    Returns
    -------
    psi : float ≥ 0
    """
    eps = 1e-6   # avoids log(0) when a bucket is empty

    baseline = np.asarray(baseline, dtype=np.float64).ravel()
    current  = np.asarray(current,  dtype=np.float64).ravel()

    if len(baseline) < buckets or len(current) < 5:
        return 0.0

    # Percentile-based bucket edges from baseline
    edges = np.percentile(baseline, np.linspace(0, 100, buckets + 1))
    edges = np.unique(edges)
    if len(edges) < 2:
        return 0.0

    # Bin counts
    base_counts, _ = np.histogram(baseline, bins=edges)
    curr_counts, _ = np.histogram(current,  bins=edges)

    # Proportions with epsilon smoothing
    base_pct = (base_counts + eps) / (len(baseline) + eps * buckets)
    curr_pct = (curr_counts + eps) / (len(current)  + eps * buckets)

    psi = float(np.sum((curr_pct - base_pct) * np.log(curr_pct / base_pct)))
    return max(0.0, psi)


def ks_test(
    baseline: np.ndarray,
    current:  np.ndarray,
    feature:  str = "",
) -> KSTestResult:
    """
    Two-sample Kolmogorov–Smirnov test for distributional equality.

    Returns KSTestResult with severity assigned based on p-value:
      p ≥ 0.05  — none (no evidence of shift)
      p < 0.05  — warning
      p < 0.01  — critical
    """
    baseline = np.asarray(baseline, dtype=np.float64).ravel()
    current  = np.asarray(current,  dtype=np.float64).ravel()

    if len(baseline) < 5 or len(current) < 5:
        return KSTestResult(feature=feature, statistic=0.0, p_value=1.0)

    ks_stat, p_val = stats.ks_2samp(baseline, current)
    return KSTestResult(
        feature=feature,
        statistic=round(float(ks_stat), 5),
        p_value=round(float(p_val), 6),
    )


# ── Drift detector class ──────────────────────────────────────────────────────
class DriftDetector:
    """
    Monitors feature distributions against a reference (training) window.

    Maintains an internal baseline set at training time.
    Call monitor_feature_drift() periodically (e.g. daily) with the
    current production DataFrame to get actionable DriftReport.

    Usage
    -----
    detector = DriftDetector()
    detector.set_reference_df(training_df)   # set once after training
    report = detector.monitor_feature_drift(training_df, today_df)
    if report.drift_detected:
        logger.warning(report.recommended_action)
    """

    def __init__(self) -> None:
        self._reference: Optional[pd.DataFrame] = None

    def set_reference_df(self, df: pd.DataFrame) -> None:
        """Store the training/reference DataFrame for future comparisons."""
        self._reference = df.copy()
        logger.info("Drift reference set", n_rows=len(df))

    def monitor_feature_drift(
        self,
        baseline_df: pd.DataFrame,
        current_df:  pd.DataFrame,
    ) -> DriftReport:
        """
        Run PSI and KS tests on the 5 key monitoring features.

        Parameters
        ----------
        baseline_df : DataFrame — training/reference window (columns from readings_to_dataframe)
        current_df  : DataFrame — current production window

        Returns
        -------
        DriftReport with per-feature scores, overall score, and recommended action.
        """
        psi_scores: dict[str, float] = {}
        ks_results: dict[str, KSTestResult] = {}

        for feat in MONITORED_FEATURES:
            # Use available features only (graceful degradation)
            base_col = baseline_df[feat].dropna().values if feat in baseline_df.columns else np.array([])
            curr_col = current_df[feat].dropna().values  if feat in current_df.columns  else np.array([])

            if len(base_col) < 5 or len(curr_col) < 5:
                psi_scores[feat] = 0.0
                ks_results[feat] = KSTestResult(feature=feat, statistic=0.0, p_value=1.0)
                continue

            psi_scores[feat] = round(compute_psi(base_col, curr_col), 5)
            ks_results[feat] = ks_test(base_col, curr_col, feature=feat)

        overall_score    = round(float(np.mean(list(psi_scores.values()))), 5)
        drift_detected   = overall_score > PSI_STABLE
        affected         = [f for f, p in psi_scores.items() if p > PSI_STABLE]

        # Determine severity
        max_psi = max(psi_scores.values(), default=0.0)
        ks_critical = any(r.severity == "critical" for r in ks_results.values())
        if max_psi > PSI_WARNING or ks_critical:
            severity = "critical"
            action = (
                "⛔ CRITICAL DRIFT — Pause automated grading. "
                f"Affected features: {', '.join(affected)}. "
                "Run lab reference check and recalibrate sensors before resuming."
            )
        elif drift_detected:
            severity = "warning"
            action = (
                "⚠ DRIFT WARNING — Schedule sensor calibration check. "
                f"Affected features: {', '.join(affected)}. "
                "Increase lab validation frequency."
            )
        else:
            severity = "none"
            action = "✓ No significant drift detected. Continue normal operation."

        logger.info(
            "Drift report generated",
            overall_psi=overall_score,
            drift_detected=drift_detected,
            severity=severity,
            n_affected=len(affected),
        )

        return DriftReport(
            timestamp=datetime.utcnow(),
            psi_scores=psi_scores,
            ks_results=ks_results,
            overall_drift_score=overall_score,
            drift_detected=drift_detected,
            affected_features=affected,
            recommended_action=action,
            severity=severity,
        )

    def check_sensor_health(self, recent_readings: list) -> SensorHealthReport:
        """
        Assess NIR spectrometer and camera health from recent readings.

        NIR health checks:
          - Stuck signal: std of nir_spectrum_raw across readings < 0.01
            (spectrometer returning constant values — lamp failure or fibre break)
          - Saturation: >5% of readings have mean absorbance > 1.4
            (integration time too long or window contaminated)

        Camera health check:
          - Low image variance: std of image_embedding[:8] across readings < 0.05
            (camera signal collapsed — lens covered or connection issue)

        Returns
        -------
        SensorHealthReport with warnings list and overall_status.
        """
        if not recent_readings:
            return SensorHealthReport(
                nir_health="unknown",
                camera_health="unknown",
                overall_status="unknown",
                warnings=["No readings available for sensor health check"],
            )

        nir_spectra = np.array([r.nir_spectrum_raw for r in recent_readings])
        image_embs  = np.array([r.image_embedding[:8] for r in recent_readings])

        warnings: list[str] = []
        nir_health    = "healthy"
        camera_health = "healthy"

        # ── NIR: stuck signal check ────────────────────────────────────────────
        nir_per_band_std = float(np.std(nir_spectra, axis=0).mean())
        if nir_per_band_std < 0.01:
            nir_health = "degraded"
            warnings.append(
                f"NIR signal appears stuck (mean band std={nir_per_band_std:.4f} < 0.01). "
                "Possible lamp failure, fibre break, or integration time error."
            )

        # ── NIR: saturation check ─────────────────────────────────────────────
        saturated_fraction = float(np.mean(nir_spectra.mean(axis=1) > 1.4))
        if saturated_fraction > 0.05:
            nir_health = "degraded"
            warnings.append(
                f"NIR saturation in {saturated_fraction*100:.1f}% of readings "
                f"(mean absorbance > 1.4). Reduce integration time or clean optical window."
            )

        # ── Camera: low variance check ────────────────────────────────────────
        cam_emb_std = float(np.std(image_embs, axis=0).mean())
        if cam_emb_std < 0.05:
            camera_health = "degraded"
            warnings.append(
                f"Camera embedding variance low (mean std={cam_emb_std:.4f} < 0.05). "
                "Possible lens obstruction, RTSP connection drop, or lighting failure."
            )

        # ── Overall status ─────────────────────────────────────────────────────
        if nir_health == "degraded" or camera_health == "degraded":
            overall = "degraded"
        else:
            overall = "healthy"

        # Escalate to critical if both sensors degraded
        if nir_health == "degraded" and camera_health == "degraded":
            overall = "critical"

        logger.info(
            "Sensor health check",
            nir=nir_health,
            camera=camera_health,
            overall=overall,
            n_warnings=len(warnings),
        )

        return SensorHealthReport(
            nir_health=nir_health,
            camera_health=camera_health,
            overall_status=overall,
            warnings=warnings,
        )
