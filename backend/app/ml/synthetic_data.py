"""
Synthetic sugarcane sensor data generator — causally grounded.

Every variable is generated from domain-correct physical relationships:

  Pol% = base + variety_offset + zone_offset + age_effect(non-linear)
         + moisture_effect + temp_effect + nir_feedback + noise

NIR spectrum bands are derived from the physics of sucrose C-H absorption
(~1680 nm) and water O-H absorption (~1450 nm), NOT drawn from random
distributions. This means model SHAP explanations will correctly attribute
Pol% to the features that actually caused it.

References:
  - Gómez et al. (2020): NIR sucrose C-H bands in sugarcane
  - Nawi et al. (2013): Harvest age × Pol% relationship
  - ASTM E1655: Standard for NIR analytical procedures
"""
from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import AsyncGenerator, Optional

import numpy as np

logger = logging.getLogger(__name__)

# ── Variety constants ─────────────────────────────────────────────────────────
VARIETY_CODES: list[str] = ["CO-86032", "CO-0238", "CO-99004", "CoM-0265", "CO-8014"]
VARIETY_OFFSETS: dict[str, float] = {
    "CO-86032": 0.0,   # baseline
    "CO-0238":  1.8,   # high-sucrose, photoperiod-sensitive
    "CO-99004": 0.5,   # mid-range
    "CoM-0265": 0.2,   # mid-range
    "CO-8014":  -1.2,  # lower sucrose, early maturity
}
VARIETY_WEIGHTS: list[float] = [0.35, 0.25, 0.20, 0.12, 0.08]

# ── Zone constants ─────────────────────────────────────────────────────────────
ZONES: list[str] = ["Zone-A", "Zone-B", "Zone-C", "Zone-D", "Zone-E", "Zone-F"]
ZONE_OFFSETS: dict[str, float] = {
    "Zone-A": 1.2,   # premium irrigated, deep soil
    "Zone-B": 0.6,   # good dryland
    "Zone-C": 0.0,   # reference zone
    "Zone-D": -0.4,  # moderate soil stress
    "Zone-E": -0.9,  # marginal land
    "Zone-F": -1.5,  # waterlogged / saline
}
# Zones with natural moisture bias (wetter zones have higher moisture)
ZONE_MOISTURE_BIAS: dict[str, float] = {
    "Zone-A": -3.0,   # irrigated but well-drained
    "Zone-B": -1.5,
    "Zone-C": 0.0,    # reference
    "Zone-D": 1.0,
    "Zone-E": 2.5,
    "Zone-F": 4.0,    # waterlogged
}

# ── Grade force ranges ────────────────────────────────────────────────────────
GRADE_RANGES: dict[str, tuple[float, float]] = {
    "PREMIUM":     (18.5, 22.0),
    "GRADE_A":     (17.0, 18.49),
    "GRADE_B":     (15.5, 16.99),
    "GRADE_C":     (14.0, 15.49),
    "SUBSTANDARD": (11.0, 13.99),
}

# ── NIR band constants (64-band, 900–1700 nm, ~12.7 nm/band) ─────────────────
NIR_N_BANDS = 64
NIR_SUCROSE_PEAK_BAND = 50   # ~1680 nm  C-H combination band
NIR_MOISTURE_PEAK_BAND = 37  # ~1450 nm  O-H stretching
NIR_FIBER_PEAK_BAND = 60     # ~2270 nm proxy (mapped to band 60)


# ── Data class ────────────────────────────────────────────────────────────────
@dataclass(eq=False)
class CaneReading:
    """
    One complete sensor snapshot for a single truck/batch grading event.

    image_embedding and nir_spectrum_raw are numpy arrays and therefore
    excluded from equality comparison (eq=False on the dataclass).
    """
    truck_id: str
    timestamp: datetime
    image_embedding: np.ndarray   = field(compare=False, repr=False)  # shape (512,)
    nir_spectrum_raw: np.ndarray  = field(compare=False, repr=False)  # shape (64,)
    moisture_proxy: float          = 0.0   # % (58–88)
    truck_weight_tonnes: float     = 0.0   # (5–35)
    variety_code: str              = "CO-86032"
    harvest_age_days: int          = 310
    field_zone: str                = "Zone-C"
    ambient_temp_c: float          = 32.0
    pol_pct_actual: float          = 0.0   # TARGET — sucrose %
    is_drift_sample: bool          = False


# ── Causal generator ──────────────────────────────────────────────────────────
class SyntheticCaneDataGenerator:
    """
    Generates causally-correct synthetic sensor readings.

    Every generated CaneReading satisfies the physical causal graph:
      variety × zone × harvest_age → base_pol
      moisture × temperature      → pol_penalty
      nir_spectrum                → derived from (pol, moisture)
      image_embedding             → weak proxy of (pol, moisture)

    Usage
    -----
    gen = SyntheticCaneDataGenerator(seed=42)
    readings = gen.generate_batch(n=1000)
    gen.introduce_drift()
    drifted = gen.generate_batch(n=200)
    """

    def __init__(self, seed: int = 42) -> None:
        self._rng = np.random.default_rng(seed)
        self._is_drifted: bool = False
        self._truck_counter: int = 0

    # ── Public control ────────────────────────────────────────────────────────
    def introduce_drift(self) -> None:
        """Activate drift mode: subsequent readings have -1.8% Pol shift."""
        self._is_drifted = True
        logger.info("Drift introduced — Pol% shifted down by 1.8 (simulates sensor ageing)")

    def reset_drift(self) -> None:
        """Return to normal generation mode."""
        self._is_drifted = False
        logger.info("Drift reset — normal generation mode active")

    # ── Causal effect functions ───────────────────────────────────────────────
    @staticmethod
    def _harvest_age_effect(age: int) -> float:
        """
        Non-linear harvest age → Pol% relationship.

        Immature (< 280d): large penalty — sucrose not yet accumulated.
        Sweet spot (280–340d): linear gain up to +3.0%.
        Slight decline (340–365d): over-ripening sugar respiration.
        Over-mature (> 365d): accelerating sucrose inversion.
        """
        if age < 280:
            return -2.0 + (age - 250) * 0.04
        elif age <= 340:
            return (age - 280) * 0.05
        elif age <= 365:
            return 3.0 - (age - 340) * 0.04
        else:
            return 1.8 - (age - 365) * 0.08

    @staticmethod
    def _moisture_effect(moisture: float) -> float:
        """
        Moisture dilutes sucrose concentration (>78%) or induces water stress (<65%).
        Both directions reduce Pol%.
        """
        if moisture > 78.0:
            return -(moisture - 78.0) * 0.18   # dilution
        elif moisture < 65.0:
            return -(65.0 - moisture) * 0.10   # drought stress
        return 0.0

    @staticmethod
    def _temp_effect(temp: float) -> float:
        """
        High temperature accelerates sucrose respiration above 34°C.
        Sucrose loss is proportional to degree excess.
        """
        if temp > 34.0:
            return -(temp - 34.0) * 0.30
        return 0.0

    # ── Physical NIR spectrum synthesis ──────────────────────────────────────
    @staticmethod
    def generate_nir_spectrum(
        pol: float,
        moisture: float,
        rng: Optional[np.random.Generator] = None,
    ) -> np.ndarray:
        """
        Synthesise a physically-motivated 64-band NIR absorbance spectrum.

        Band assignments (900–1700 nm range, 12.7 nm/band):
          Bands 48–52 (~1680 nm): sucrose C-H combination band
          Bands 35–40 (~1450 nm): water O-H stretching band
          Bands 58–62 (~2270 nm proxy): fibre C-O stretching

        Sucrose intensity scales monotonically with Pol%.
        Moisture intensity scales monotonically with moisture_proxy.
        Base spectrum is a cellulose absorption background.
        Gaussian noise (σ=0.008) simulates instrument noise.
        """
        if rng is None:
            rng = np.random.default_rng()

        bands = np.arange(NIR_N_BANDS, dtype=np.float64)

        # Cellulose background (broad absorption baseline)
        base = 0.15 + 0.05 * np.sin(bands / 200.0)

        # ── Sucrose C-H peak (~1680 nm, band 50) ─────────────────────────────
        sucrose_intensity = float(np.clip(0.3 + (pol - 16.0) * 0.04, 0.10, 0.70))
        sucrose_peak = sucrose_intensity * np.exp(-0.5 * ((bands - NIR_SUCROSE_PEAK_BAND) / 2.5) ** 2)

        # ── Water O-H peak (~1450 nm, band 37) ───────────────────────────────
        moisture_intensity = float(np.clip(0.1 + (moisture - 65.0) * 0.012, 0.05, 0.50))
        moisture_peak = moisture_intensity * np.exp(-0.5 * ((bands - NIR_MOISTURE_PEAK_BAND) / 2.5) ** 2)

        # ── Fibre C-O band (fixed ~0.2 intensity, band 60) ───────────────────
        fiber_peak = 0.20 * np.exp(-0.5 * ((bands - NIR_FIBER_PEAK_BAND) / 2.5) ** 2)

        # ── Instrument noise ──────────────────────────────────────────────────
        noise = rng.normal(0.0, 0.008, size=NIR_N_BANDS)

        spectrum = base + sucrose_peak + moisture_peak + fiber_peak + noise
        return np.clip(spectrum, 0.0, 1.5)

    def _generate_image_embedding(self, pol: float, moisture: float) -> np.ndarray:
        """
        Simulate a 512-dim MobileNetV2 GAP embedding.

        The camera sees surface appearance, which correlates WEAKLY with Pol%.
        Signal injected into dims 0-7 (pol proxy) and 8-15 (moisture proxy)
        at low SNR to reflect real-world visual-quality uncertainty.
        L2-normalised to unit sphere (typical GAP output behaviour).
        """
        emb = self._rng.standard_normal(512)

        pol_signal = (pol - 16.0) / 8.0
        moisture_signal = (moisture - 72.0) / 15.0

        # Weak pol signal in dims 0-7
        emb[0:8] += pol_signal * 0.8 + self._rng.normal(0.0, 0.3, 8)
        # Weak moisture signal (negative direction) in dims 8-15
        emb[8:16] -= moisture_signal * 0.5 + self._rng.normal(0.0, 0.3, 8)

        # L2 normalise (unit sphere — typical CNN embedding normalisation)
        norm = float(np.linalg.norm(emb))
        if norm > 1e-8:
            emb = emb / norm
        return emb

    # ── Core reading generation ───────────────────────────────────────────────
    def _generate_unconstrained(self, is_drifted: bool = False) -> CaneReading:
        """Generate one reading from the full causal generative model."""
        rng = self._rng
        self._truck_counter += 1

        # ── Sample covariates ─────────────────────────────────────────────────
        variety = str(rng.choice(VARIETY_CODES, p=VARIETY_WEIGHTS))
        zone = str(rng.choice(ZONES))
        age = int(rng.integers(240, 401))
        # Moisture baseline ± zone bias, clipped to physiological range
        base_moisture = float(rng.uniform(58.0, 88.0))
        moisture = float(np.clip(base_moisture + ZONE_MOISTURE_BIAS[zone], 58.0, 88.0))
        temp = float(rng.uniform(22.0, 42.0))
        weight = float(rng.uniform(5.0, 35.0))

        # ── Compute preliminary Pol (without NIR feedback loop) ───────────────
        variety_offset = VARIETY_OFFSETS[variety]
        zone_offset = ZONE_OFFSETS[zone]
        age_eff = self._harvest_age_effect(age)
        moist_eff = self._moisture_effect(moisture)
        temp_eff = self._temp_effect(temp)
        drift_penalty = -1.8 if is_drifted else 0.0

        preliminary_pol = (
            16.5
            + variety_offset
            + zone_offset
            + age_eff
            + moist_eff
            + temp_eff
            + drift_penalty
        )

        # ── Generate NIR from preliminary pol ────────────────────────────────
        nir = self.generate_nir_spectrum(preliminary_pol, moisture, rng=rng)

        # ── NIR feedback: high sucrose signal boosts pol estimate ─────────────
        nir_sucrose_mean = float(np.mean(nir[48:52]))
        nir_feedback = max(0.0, (nir_sucrose_mean - 0.45) * 2.0)

        # ── Final pol with measurement noise ─────────────────────────────────
        pol = float(np.clip(
            preliminary_pol + nir_feedback + float(rng.normal(0.0, 0.12)),
            11.0, 22.5,
        ))

        # ── Image embedding (weak modality) ───────────────────────────────────
        image_emb = self._generate_image_embedding(pol, moisture)

        return CaneReading(
            truck_id=f"TRK-{self._truck_counter:05d}",
            timestamp=datetime.utcnow(),
            image_embedding=image_emb,
            nir_spectrum_raw=nir,
            moisture_proxy=round(moisture, 3),
            truck_weight_tonnes=round(weight, 2),
            variety_code=variety,
            harvest_age_days=age,
            field_zone=zone,
            ambient_temp_c=round(temp, 2),
            pol_pct_actual=round(pol, 4),
            is_drift_sample=is_drifted,
        )

    # ── Public API ────────────────────────────────────────────────────────────
    def generate_single(
        self,
        truck_id: Optional[str] = None,
        timestamp: Optional[datetime] = None,
        force_grade: Optional[str] = None,
    ) -> CaneReading:
        """
        Generate one CaneReading, optionally constrained to a grade range.

        Parameters
        ----------
        force_grade : one of PREMIUM / GRADE_A / GRADE_B / GRADE_C / SUBSTANDARD
            Uses rejection sampling (up to 1000 iterations) to produce a
            reading whose pol_pct_actual falls in the grade's range.
            If sampling fails, forces pol directly and regenerates NIR.
        """
        if force_grade and force_grade not in GRADE_RANGES:
            raise ValueError(f"force_grade must be one of {list(GRADE_RANGES)}")

        reading = self._generate_unconstrained(is_drifted=self._is_drifted)

        if force_grade:
            lo, hi = GRADE_RANGES[force_grade]
            # Rejection sampling
            for _ in range(1000):
                if lo <= reading.pol_pct_actual <= hi:
                    break
                reading = self._generate_unconstrained(is_drifted=self._is_drifted)
            else:
                # Fallback: clamp pol to target and rebuild NIR/image consistently
                target_pol = float(self._rng.uniform(lo, hi))
                nir = self.generate_nir_spectrum(target_pol, reading.moisture_proxy, rng=self._rng)
                nir_sucrose_mean = float(np.mean(nir[48:52]))
                nir_feedback = max(0.0, (nir_sucrose_mean - 0.45) * 2.0)
                pol = float(np.clip(target_pol + nir_feedback * 0.1, lo, hi))
                reading.pol_pct_actual = round(pol, 4)
                reading.nir_spectrum_raw = nir
                reading.image_embedding = self._generate_image_embedding(pol, reading.moisture_proxy)

        if truck_id is not None:
            reading.truck_id = truck_id
        if timestamp is not None:
            reading.timestamp = timestamp

        return reading

    def generate_batch(self, n: int = 1000) -> list[CaneReading]:
        """
        Generate n readings and log grade distribution statistics.
        """
        readings = [
            self._generate_unconstrained(is_drifted=self._is_drifted)
            for _ in range(n)
        ]

        pols = [r.pol_pct_actual for r in readings]
        from app.ml.ensemble import assign_grade
        grades = [assign_grade(p) for p in pols]
        grade_counts: dict[str, int] = {}
        for g in grades:
            grade_counts[g] = grade_counts.get(g, 0) + 1

        logger.info(
            "Batch generated",
            n=n,
            pol_mean=round(float(np.mean(pols)), 3),
            pol_std=round(float(np.std(pols)), 3),
            grade_distribution=grade_counts,
            drifted=self._is_drifted,
        )
        return readings

    def generate_historical(
        self,
        days: int = 30,
        trucks_per_day: int = 40,
    ) -> list[CaneReading]:
        """
        Generate readings spread across `days` of mill operation.
        Timestamps distributed 6 AM–10 PM each operating day.
        """
        readings: list[CaneReading] = []
        base_date = datetime.utcnow() - timedelta(days=days)

        for day_offset in range(days):
            day_base = base_date + timedelta(days=day_offset)
            for _ in range(trucks_per_day):
                # Random hour between 6 AM (6h) and 10 PM (22h)
                hour = float(self._rng.uniform(6.0, 22.0))
                ts = day_base + timedelta(hours=hour)
                reading = self._generate_unconstrained(is_drifted=self._is_drifted)
                reading.timestamp = ts
                readings.append(reading)

        logger.info(
            "Historical dataset generated",
            days=days,
            trucks_per_day=trucks_per_day,
            total_readings=len(readings),
        )
        return readings

    async def stream_readings(
        self,
        interval_seconds: float = 8.0,
    ) -> AsyncGenerator[CaneReading, None]:
        """
        Async generator: yields one reading every `interval_seconds`.
        Useful for live dashboard simulation or edge-device testing.

        Usage:
            async for reading in gen.stream_readings(8.0):
                process(reading)
        """
        while True:
            yield self._generate_unconstrained(is_drifted=self._is_drifted)
            await asyncio.sleep(interval_seconds)
