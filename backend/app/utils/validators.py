"""Input validation utilities for sensor readings."""
from __future__ import annotations

from app.models.schemas import SensorReading


def validate_sensor_reading(payload: SensorReading) -> None:
    """
    Additional cross-field validation beyond Pydantic schema.
    Raises ValueError with a human-readable message on invalid input.
    """
    errors: list[str] = []

    # At least one measurable input must be present
    has_measurement = any([
        payload.brix is not None,
        payload.moisture is not None,
        payload.nir_spectrum is not None,
        payload.fiber_percentage is not None,
    ])
    if not has_measurement:
        errors.append(
            "At least one sensor measurement (brix, moisture, fiber_percentage, or nir_spectrum) must be provided."
        )

    # Brix must be ≥ Pol (sucrose can't exceed total dissolved solids)
    # This is a simplified check; actual pol is predicted, but user-supplied brix
    # should not be unreasonably low relative to realistic pol expectations.
    if payload.brix is not None and payload.brix < 8.0:
        errors.append(f"Brix reading {payload.brix} is below expected minimum (8.0) for sugarcane.")

    # Moisture + fiber shouldn't exceed 97% (some dry matter must exist)
    if payload.moisture is not None and payload.fiber_percentage is not None:
        if payload.moisture + payload.fiber_percentage > 96.0:
            errors.append(
                f"Moisture ({payload.moisture}%) + Fiber ({payload.fiber_percentage}%) exceeds 96% — "
                "check sensor readings."
            )

    # NIR spectrum sanity
    if payload.nir_spectrum is not None:
        nir = payload.nir_spectrum
        avg_abs = sum(nir) / len(nir)
        if avg_abs < 0.001:
            errors.append("NIR spectrum appears to be all zeros — sensor may be offline.")
        if avg_abs > 4.5:
            errors.append("NIR absorbance values are unusually high — check sensor calibration.")

    if errors:
        raise ValueError("; ".join(errors))
