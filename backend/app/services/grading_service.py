"""Core grading service — ML inference + LLM explanation."""
from __future__ import annotations

import asyncio
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import TYPE_CHECKING, Any, Optional

import numpy as np
import structlog

from app.config import settings
from app.models.schemas import GradingRequest, GradingResponse, SHAPItemSchema

if TYPE_CHECKING:
    pass

logger = structlog.get_logger(__name__)

# Prometheus counters (lazy import to avoid startup crash if missing)
try:
    from prometheus_client import Counter, Histogram
    _PREDS = Counter("caneiq_predictions_total", "Total predictions", ["grade"])
    _LATENCY = Histogram(
        "caneiq_inference_latency_seconds", "Inference latency",
        buckets=[0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0],
    )
    _PROMETHEUS_OK = True
except Exception:
    _PROMETHEUS_OK = False

_GRADE_COLORS: dict[str, str] = {
    "PREMIUM":     "#f59e0b",
    "GRADE_A":     "#22c55e",
    "GRADE_B":     "#3b82f6",
    "GRADE_C":     "#f97316",
    "SUBSTANDARD": "#ef4444",
}

_VARIETY_ALIASES: dict[str, str] = {
    "co-86032": "CO-86032",
    "co-0238":  "CO-0238",
    "co-99004": "CO-99004",
    "com-0265": "CoM-0265",
    "co-8014":  "CO-8014",
}


def _normalize_variety(variety: Optional[str]) -> str:
    if not variety:
        return "CO-86032"
    return _VARIETY_ALIASES.get(variety.lower(), "CO-86032")


def build_cane_reading(
    truck_id: str,
    variety_code: str = "CO-86032",
    field_zone: str = "Zone-C",
    harvest_age_days: int = 310,
    truck_weight_tonnes: float = 25.0,
    ambient_temp_c: float = 30.0,
    *,
    generator=None,
):
    """Build a CaneReading from explicit fields, filling any gaps via the generator."""
    from app.ml.synthetic_data import CaneReading, SyntheticCaneDataGenerator

    if generator is None:
        generator = SyntheticCaneDataGenerator(seed=None)

    rng = generator._rng

    # Estimate moisture from zone bias
    zone_moisture_bias = {
        "Zone-A": -3.0, "Zone-B": -1.5, "Zone-C": 0.0,
        "Zone-D": 1.0,  "Zone-E": 2.5,  "Zone-F": 4.0,
    }
    base_moisture = 72.0 + zone_moisture_bias.get(field_zone, 0.0) + rng.normal(0, 2.0)
    moisture = float(np.clip(base_moisture, 58.0, 88.0))

    # Estimate a preliminary pol for NIR generation
    variety_offsets = {
        "CO-86032": 0.0, "CO-0238": 1.8, "CO-99004": 0.5, "CoM-0265": 0.2, "CO-8014": -1.2,
    }
    zone_offsets = {
        "Zone-A": 1.2, "Zone-B": 0.6, "Zone-C": 0.0,
        "Zone-D": -0.4, "Zone-E": -0.9, "Zone-F": -1.5,
    }
    v_off   = variety_offsets.get(variety_code, 0.0)
    z_off   = zone_offsets.get(field_zone, 0.0)
    age_eff = SyntheticCaneDataGenerator._harvest_age_effect(harvest_age_days)
    m_eff   = -0.08 * (moisture - 72.0)
    t_eff   = -0.04 * (ambient_temp_c - 28.0)
    pol_prelim = np.clip(16.5 + v_off + z_off + age_eff + m_eff + t_eff, 11.0, 23.0)

    nir_raw     = SyntheticCaneDataGenerator.generate_nir_spectrum(float(pol_prelim), moisture, rng)
    image_emb   = rng.normal(0, 0.1, 512).astype(np.float32)
    image_emb  /= (np.linalg.norm(image_emb) + 1e-8)

    return CaneReading(
        truck_id            = truck_id,
        timestamp           = datetime.now(timezone.utc),
        image_embedding     = image_emb,
        nir_spectrum_raw    = nir_raw,
        moisture_proxy      = moisture,
        truck_weight_tonnes = truck_weight_tonnes,
        variety_code        = variety_code,
        harvest_age_days    = harvest_age_days,
        field_zone          = field_zone,
        ambient_temp_c      = ambient_temp_c,
        pol_pct_actual      = 0.0,
        is_drift_sample     = False,
    )


async def enhance_explanation_with_llm(
    template: str,
    pol_pct: float,
    grade: str,
    truck_id: str,
    top_factors: list[str],
) -> str:
    """
    Call Claude claude-sonnet-4-20250514 to enhance the template explanation.
    Falls back to template on any error or if API key is absent.
    """
    if not settings.anthropic_api_key:
        return template

    try:
        import anthropic

        client = anthropic.AsyncAnthropic(api_key=settings.anthropic_api_key)
        factors_str = ", ".join(top_factors[:3]) if top_factors else "NIR sucrose band"

        msg = await client.messages.create(
            model="claude-sonnet-4-20250514",
            max_tokens=120,
            system=(
                "You are an AI embedded in an industrial sugarcane mill in Tamil Nadu, India. "
                "Explain Pol% predictions in 2-3 sentences for mill managers. "
                "Use Indian agricultural context. Be concise and actionable."
            ),
            messages=[{
                "role": "user",
                "content": (
                    f"Truck {truck_id} predicted at {pol_pct:.1f}% Pol, grade {grade}. "
                    f"Top driving factors: {factors_str}. "
                    f"Provide a brief mill-manager explanation."
                ),
            }],
        )
        return msg.content[0].text.strip()
    except Exception as exc:
        logger.warning("LLM explanation failed, using template", error=str(exc))
        return template


async def predict_and_explain(
    request: GradingRequest,
    app_state: Any,
    *,
    generator=None,
) -> GradingResponse:
    """
    Full inference pipeline:
      1. Build CaneReading from request
      2. ensemble.predict(reading) → PolPrediction
      3. explainer.explain(reading, prediction) → ExplanationResult
      4. enhance_explanation_with_llm (non-blocking)
      5. Build and return GradingResponse
    """
    t0 = time.perf_counter()

    variety  = _normalize_variety(request.variety_code)
    zone     = request.field_zone     or "Zone-C"
    age      = request.harvest_age_days or 310
    weight   = request.truck_weight_tonnes or 25.0
    temp     = request.ambient_temp_c  or 30.0

    reading = build_cane_reading(
        truck_id            = request.truck_id,
        variety_code        = variety,
        field_zone          = zone,
        harvest_age_days    = age,
        truck_weight_tonnes = weight,
        ambient_temp_c      = temp,
        generator           = generator,
    )

    # ── ML inference ─────────────────────────────────────────────────────────
    ensemble  = app_state.ensemble
    explainer = app_state.explainer
    prediction = ensemble.predict(reading)

    # ── SHAP explanation ──────────────────────────────────────────────────────
    shap_items: list[SHAPItemSchema] = []
    template   = f"Truck {request.truck_id} predicted at {prediction.pol_pct:.1f}% Pol ({prediction.grade})."
    try:
        exp_result = explainer.explain(reading, prediction)
        template   = exp_result.template_explanation
        shap_items = [
            SHAPItemSchema(
                feature_name  = item.feature_name,
                display_name  = item.display_name,
                shap_value    = item.shap_value,
                feature_value = item.feature_value,
                description   = item.description,
                direction      = item.direction,
            )
            for item in exp_result.waterfall_items
        ]
        top_factors = [i.display_name for i in exp_result.top_positive_factors]
    except Exception as exc:
        logger.warning("SHAP explain failed", error=str(exc))
        top_factors = []

    # ── LLM enhancement (fire-and-forget with timeout) ────────────────────────
    nl_explanation = template
    try:
        nl_explanation = await asyncio.wait_for(
            enhance_explanation_with_llm(template, prediction.pol_pct, prediction.grade,
                                         request.truck_id, top_factors),
            timeout=3.0,
        )
    except Exception:
        nl_explanation = template

    latency_ms = (time.perf_counter() - t0) * 1000.0

    # ── Prometheus ────────────────────────────────────────────────────────────
    if _PROMETHEUS_OK:
        try:
            _PREDS.labels(grade=prediction.grade).inc()
            _LATENCY.observe(latency_ms / 1000.0)
        except Exception:
            pass

    return GradingResponse(
        session_id                   = str(__import__("uuid").uuid4()),
        truck_id                     = request.truck_id,
        truck_number                 = request.truck_number or request.truck_id,
        pol_pct                      = round(prediction.pol_pct, 4),
        confidence                   = round(prediction.confidence, 4),
        grade                        = prediction.grade,
        grade_color                  = _GRADE_COLORS.get(prediction.grade, "#6b7280"),
        uncertainty_lower            = round(prediction.uncertainty_lower, 3),
        uncertainty_upper            = round(prediction.uncertainty_upper, 3),
        xgb_prediction               = round(prediction.xgb_prediction, 4),
        ridge_prediction             = round(prediction.ridge_prediction, 4),
        image_prediction             = round(prediction.image_prediction, 4),
        modality_weights             = prediction.modality_weights,
        inference_latency_ms         = round(latency_ms, 2),
        natural_language_explanation = nl_explanation,
        shap_data                    = shap_items,
        moisture_proxy               = round(reading.moisture_proxy, 2),
        truck_weight_tonnes          = reading.truck_weight_tonnes,
        variety_code                 = reading.variety_code,
        field_zone                   = reading.field_zone,
        harvest_age_days             = reading.harvest_age_days,
        timestamp                    = datetime.now(timezone.utc).isoformat(),
    )
