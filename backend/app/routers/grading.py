"""Grading router — Pol% prediction, simulation, session history."""
from __future__ import annotations

import asyncio
import json
import uuid
from datetime import datetime, timezone
from typing import Any, AsyncGenerator, Optional

import structlog
from fastapi import APIRouter, Depends, Query, Request, Response
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession
from sse_starlette.sse import EventSourceResponse

from app.models.database import GradingSession, Truck, get_db
from app.models.schemas import GradingRequest, GradingResponse
from app.services.grading_service import predict_and_explain

logger = structlog.get_logger(__name__)
router = APIRouter()


# ── helpers ───────────────────────────────────────────────────────────────────

def _session_to_response(s: GradingSession) -> dict[str, Any]:
    """Convert ORM row → response dict (partial GradingResponse)."""
    shap_raw = s.shap_values or []
    shap_data = (
        shap_raw if isinstance(shap_raw, list) else []
    )
    return {
        "session_id":                   str(s.id),
        "truck_id":                     s.truck_id or "",
        "truck_number":                 s.truck_id or "",
        "pol_pct":                      s.pol_pct,
        "confidence":                   s.confidence,
        "grade":                        s.grade,
        "grade_color":                  {
            "PREMIUM": "#f59e0b", "GRADE_A": "#22c55e",
            "GRADE_B": "#3b82f6", "GRADE_C": "#f97316", "SUBSTANDARD": "#ef4444",
        }.get(s.grade, "#6b7280"),
        "uncertainty_lower":            s.uncertainty_lower,
        "uncertainty_upper":            s.uncertainty_upper,
        "xgb_prediction":               s.xgb_prediction or 0.0,
        "ridge_prediction":             s.baseline_prediction or 0.0,
        "image_prediction":             s.cnn_prediction or 0.0,
        "modality_weights":             s.modality_weights or {},
        "inference_latency_ms":         s.inference_latency_ms or 0.0,
        "natural_language_explanation": s.natural_language_explanation or "",
        "shap_data":                    shap_data,
        "moisture_proxy":               s.moisture_proxy or 0.0,
        "truck_weight_tonnes":          s.truck_weight_tonnes or 0.0,
        "variety_code":                 s.variety_code or "CO-86032",
        "field_zone":                   s.field_zone or "Zone-C",
        "harvest_age_days":             s.harvest_age_days or 310,
        "timestamp":                    s.timestamp.isoformat() if s.timestamp else "",
    }


async def _save_response(response: GradingResponse, db: AsyncSession) -> str:
    """Persist GradingResponse to grading_sessions and return session_id str."""
    session_id = uuid.uuid4()

    # Ensure truck row exists. db.get() checks the identity map first, so
    # trucks already added in this session (e.g. by a previous batch item)
    # are found without hitting the DB again.  No rollback needed.
    existing = await db.get(Truck, response.truck_id)
    if existing is None:
        truck = Truck(
            truck_id       = response.truck_id,
            vehicle_number = response.truck_number,
            driver_name    = "Unknown",
            farm_id        = "FARM-001",
            variety_code   = response.variety_code,
            field_zone     = response.field_zone,
        )
        db.add(truck)

    shap_list = [item.model_dump() for item in response.shap_data]

    session = GradingSession(
        id                          = session_id,
        truck_id                    = response.truck_id,
        timestamp                   = datetime.now(timezone.utc),
        pol_pct                     = response.pol_pct,
        confidence                  = response.confidence,
        grade                       = response.grade,
        uncertainty_lower           = response.uncertainty_lower,
        uncertainty_upper           = response.uncertainty_upper,
        cnn_prediction              = response.image_prediction,
        xgb_prediction              = response.xgb_prediction,
        baseline_prediction         = response.ridge_prediction,
        modality_weights            = response.modality_weights,
        shap_values                 = shap_list,
        natural_language_explanation= response.natural_language_explanation,
        inference_latency_ms        = response.inference_latency_ms,
        moisture_proxy              = response.moisture_proxy,
        truck_weight_tonnes         = response.truck_weight_tonnes,
        variety_code                = response.variety_code,
        field_zone                  = response.field_zone,
        harvest_age_days            = response.harvest_age_days,
        sensor_health_status        = "OK",
    )
    db.add(session)
    await db.flush()
    return str(session_id)


# ── POST /predict ─────────────────────────────────────────────────────────────
@router.post("/predict", response_model=GradingResponse, summary="Grade a cane truck")
async def predict(
    request_body: GradingRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> Response:
    grading_response = await predict_and_explain(request_body, request.app.state)
    session_id = await _save_response(grading_response, db)
    grading_response = grading_response.model_copy(update={"session_id": session_id})

    # Periodic drift check every 50 predictions
    request.app.state.prediction_count += 1
    if request.app.state.prediction_count % 50 == 0:
        logger.info("drift_check_triggered", count=request.app.state.prediction_count)

    logger.info(
        "prediction",
        truck_id   = grading_response.truck_id,
        pol_pct    = grading_response.pol_pct,
        grade      = grading_response.grade,
        confidence = grading_response.confidence,
        latency_ms = grading_response.inference_latency_ms,
    )

    resp = Response(
        content     = grading_response.model_dump_json(),
        media_type  = "application/json",
    )
    resp.headers["X-Inference-Latency-MS"] = str(grading_response.inference_latency_ms)
    resp.headers["X-Model-Version"]        = grading_response.variety_code
    resp.headers["X-Confidence"]           = str(grading_response.confidence)
    return resp


# ── POST /simulate ────────────────────────────────────────────────────────────
@router.post("/simulate", response_model=GradingResponse, summary="Demo: simulate a random truck reading")
async def simulate(
    request: Request,
    scenario: str = Query(default="normal", enum=["normal", "premium", "quality_alert"]),
    db: AsyncSession = Depends(get_db),
) -> GradingResponse:
    """Primary demo endpoint — generates a synthetic reading and returns a full GradingResponse."""
    from app.ml.synthetic_data import SyntheticCaneDataGenerator
    from app.services.grading_service import predict_and_explain as _predict

    gen = SyntheticCaneDataGenerator(seed=None)

    force_grade = None
    if scenario == "premium":
        force_grade = "PREMIUM"
    elif scenario == "quality_alert":
        force_grade = "SUBSTANDARD"

    synthetic = gen.generate_single(force_grade=force_grade)

    grading_req = GradingRequest(
        truck_id            = synthetic.truck_id,
        truck_number        = f"TN 38 SIM {synthetic.truck_id[-4:]}",
        variety_code        = synthetic.variety_code,
        field_zone          = synthetic.field_zone,
        harvest_age_days    = synthetic.harvest_age_days,
        truck_weight_tonnes = synthetic.truck_weight_tonnes,
        ambient_temp_c      = synthetic.ambient_temp_c,
    )

    grading_response = await _predict(grading_req, request.app.state, generator=gen)
    session_id = await _save_response(grading_response, db)
    grading_response = grading_response.model_copy(update={"session_id": session_id})

    request.app.state.prediction_count += 1
    logger.info(
        "simulate",
        truck_id  = grading_response.truck_id,
        pol_pct   = grading_response.pol_pct,
        grade     = grading_response.grade,
        scenario  = scenario,
    )
    return grading_response


# ── POST /batch ───────────────────────────────────────────────────────────────
@router.post("/batch", summary="Batch-grade up to 10 trucks in a single API call")
async def batch_predict(
    requests_body: list[GradingRequest],
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    """
    Grade up to 10 trucks per call, all sharing one DB session.
    ML inference is sequential (CPython GIL means asyncio.gather gives no
    speedup for CPU-bound sklearn/numpy work).  The benefit vs N separate calls
    is one TCP round-trip instead of N.
    """
    from fastapi import HTTPException
    if not requests_body:
        raise HTTPException(status_code=422, detail="Request list must not be empty")
    if len(requests_body) > 10:
        raise HTTPException(status_code=422, detail="Batch size max is 10")

    output: list[dict[str, Any]] = []
    for i, req in enumerate(requests_body):
        try:
            gr = await predict_and_explain(req, request.app.state)
            session_id = await _save_response(gr, db)
            gr = gr.model_copy(update={"session_id": session_id})
            output.append(gr.model_dump())
        except Exception as exc:
            logger.error("batch_item_failed", index=i, error=str(exc))
            output.append({"error": str(exc), "index": i})

    request.app.state.prediction_count += len(requests_body)
    logger.info("batch_predict", count=len(requests_body))
    return output


# ── GET /sessions ─────────────────────────────────────────────────────────────
@router.get("/sessions", summary="List grading sessions (paginated)")
async def list_sessions(
    page:      int           = Query(default=1, ge=1),
    size:      int           = Query(default=50, ge=1, le=200),
    grade:     Optional[str] = Query(default=None),
    truck_id:  Optional[str] = Query(default=None),
    db:        AsyncSession  = Depends(get_db),
) -> dict[str, Any]:
    q = select(GradingSession).order_by(desc(GradingSession.timestamp))
    if grade:
        q = q.where(GradingSession.grade == grade)
    if truck_id:
        q = q.where(GradingSession.truck_id == truck_id)

    # Count
    from sqlalchemy import func
    count_q = select(func.count()).select_from(q.subquery())
    total   = (await db.execute(count_q)).scalar_one()

    q = q.offset((page - 1) * size).limit(size)
    rows = (await db.execute(q)).scalars().all()

    return {
        "sessions": [_session_to_response(r) for r in rows],
        "total":    total,
        "page":     page,
        "size":     size,
    }


# ── GET /sessions/{session_id} ────────────────────────────────────────────────
@router.get("/sessions/{session_id}", summary="Get a single grading session")
async def get_session(session_id: str, db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    try:
        sid = uuid.UUID(session_id)
    except ValueError:
        from fastapi import HTTPException
        raise HTTPException(status_code=422, detail="Invalid session_id UUID")

    row = await db.get(GradingSession, sid)
    if row is None:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail="Session not found")
    return _session_to_response(row)


# ── GET /simulate-stream (SSE) ────────────────────────────────────────────────
@router.get("/simulate-stream", summary="Server-Sent Events: live simulated readings")
async def simulate_stream(
    request:  Request,
    interval: int = Query(default=8, ge=2, le=60, description="Seconds between events"),
    scenario: str = Query(default="normal", enum=["normal", "premium", "quality_alert"]),
) -> EventSourceResponse:
    async def _generator() -> AsyncGenerator[dict[str, str], None]:
        from app.ml.synthetic_data import SyntheticCaneDataGenerator
        gen = SyntheticCaneDataGenerator(seed=None)

        force_grade = None
        if scenario == "premium":
            force_grade = "PREMIUM"
        elif scenario == "quality_alert":
            force_grade = "SUBSTANDARD"

        while True:
            if await request.is_disconnected():
                break
            try:
                synthetic = gen.generate_single(force_grade=force_grade)
                grading_req = GradingRequest(
                    truck_id            = synthetic.truck_id,
                    variety_code        = synthetic.variety_code,
                    field_zone          = synthetic.field_zone,
                    harvest_age_days    = synthetic.harvest_age_days,
                    truck_weight_tonnes = synthetic.truck_weight_tonnes,
                    ambient_temp_c      = synthetic.ambient_temp_c,
                )
                response = await predict_and_explain(grading_req, request.app.state, generator=gen)
                yield {"data": response.model_dump_json()}
            except Exception as exc:
                logger.warning("SSE generator error", error=str(exc))
                yield {"data": json.dumps({"error": str(exc)})}

            await asyncio.sleep(interval)

    return EventSourceResponse(_generator())
