"""ROI calculation service."""
from __future__ import annotations

from app.models.schemas import ROIInput, ROIResult

# CaneIQ model performance constants
CANEIQ_POL_MAE = 0.18   # ±0.18% Pol accuracy
CANEIQ_COST_PER_SAMPLE_USD = 0.08
CANEIQ_SETUP_COST_USD = 25_000.0   # one-time deployment cost


class ROIService:
    """Compute financial return of CaneIQ vs. manual titration."""

    def calculate(self, inp: ROIInput) -> ROIResult:
        total_samples = inp.daily_trucks * inp.days

        # Pol% accuracy gain → revenue impact
        # For every 1% Pol accuracy improvement on a tonne of cane:
        # At typical sucrose price ≈ $350/tonne of sucrose,
        # pol improvement on raw cane weight translates to additional revenue.
        pol_accuracy_gain = inp.baseline_pol_error - CANEIQ_POL_MAE  # e.g. 0.45 - 0.18 = 0.27%
        pol_accuracy_gain = max(pol_accuracy_gain, 0.0)

        # Revenue gain: additional Pol% correctly identified × weight × price
        revenue_per_truck = pol_accuracy_gain / 100.0 * inp.avg_weight_tonnes * inp.cane_price_per_tonne
        revenue_gain_total = revenue_per_truck * inp.daily_trucks * inp.days

        # Manual grading cost saved
        manual_cost_saved = inp.manual_grading_cost_per_truck * inp.daily_trucks * inp.days

        # CaneIQ operating cost
        ai_cost = CANEIQ_COST_PER_SAMPLE_USD * total_samples + CANEIQ_SETUP_COST_USD

        total_benefit = revenue_gain_total + manual_cost_saved
        net_roi = total_benefit - ai_cost
        roi_pct = (net_roi / ai_cost * 100) if ai_cost > 0 else 0.0

        # Payback in days
        daily_benefit = (revenue_gain_total + manual_cost_saved) / max(inp.days, 1)
        payback_days = int(CANEIQ_SETUP_COST_USD / daily_benefit) if daily_benefit > 0 else 9999

        # Annual projection from actual period
        annual_scale = 365.0 / max(inp.days, 1)
        annual_projected = net_roi * annual_scale

        return ROIResult(
            daily_trucks=inp.daily_trucks,
            avg_weight_tonnes=inp.avg_weight_tonnes,
            period_days=inp.days,
            ai_pol_mae=CANEIQ_POL_MAE,
            baseline_pol_mae=inp.baseline_pol_error,
            pol_accuracy_gain=round(pol_accuracy_gain, 4),
            revenue_gain_total=round(revenue_gain_total, 2),
            manual_grading_cost_saved=round(manual_cost_saved, 2),
            total_roi=round(net_roi, 2),
            roi_percentage=round(roi_pct, 1),
            payback_days=payback_days,
            annual_projected_gain=round(annual_projected, 2),
        )
