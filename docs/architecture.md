# CaneIQ — System Architecture

## 1. System Overview

CaneIQ is a real-time AI-powered sugarcane quality grading platform designed for industrial sugar mills. It replaces slow manual wet-chemistry titration (15–20 minutes per sample) with an ML-driven pipeline that delivers Pol% predictions within **47 ms** end-to-end at the truck intake gate.

### Key Design Principles
- **Edge-first**: Primary inference runs on NVIDIA Jetson Orin Nano at the mill gate, tolerating network outages
- **Async-everywhere**: FastAPI + asyncpg for non-blocking I/O at scale
- **Explainable**: Every prediction ships with SHAP feature attribution
- **Drift-aware**: PSI + KS tests monitor for sensor calibration drift in production

---

## 2. Full Data Flow

```
TRUCK ARRIVES AT MILL GATE
         │
         ▼
┌─────────────────────────────────────────────┐
│          SENSOR ARRAY (Layer 0)              │
│                                             │
│  ┌──────────────┐  ┌─────────────────────┐  │
│  │ NIR           │  │  Brix Refractometer │  │
│  │ Spectrometer  │  │  (Atago PAL-1)      │  │
│  │ 900–1700 nm   │  └──────────┬──────────┘  │
│  │ 128-band      │             │              │
│  └──────┬────────┘  ┌──────────┴──────────┐  │
│         │           │  Load Cell (weight) │  │
│  ┌──────┴────────┐  │  Moisture Sensor    │  │
│  │ Camera (RTSP) │  │  Temp Probe        │  │
│  │ Quality image │  └─────────────────────┘  │
│  └──────┬────────┘                           │
└─────────┼───────────────────────────────────┘
          │ RS-485 / USB / RTSP
          ▼
┌─────────────────────────────────────────────┐
│     EDGE COMPUTE — NVIDIA Jetson Orin Nano   │
│     (Layer 1)                               │
│                                             │
│  ┌────────────────────────────────────────┐  │
│  │  Sensor Driver (Python asyncio)        │  │
│  │  NIR preprocessing: baseline, SG-1    │  │
│  │  TensorRT model (FP16, 8ms inference) │  │
│  │  Offline SQLite ring-buffer (2000 rec)│  │
│  │  Mosquitto MQTT broker               │  │
│  └──────────────────┬─────────────────────┘  │
└─────────────────────┼───────────────────────┘
                      │ HTTPS + MQTT over LAN
                      ▼
┌─────────────────────────────────────────────┐
│     FASTAPI BACKEND (Layer 2)               │
│                                             │
│  ┌──────────────────────────────────────┐   │
│  │  /api/v1/grading/predict             │   │
│  │  ├── Feature Engineering             │   │
│  │  │   (NIR indices, Brix/fiber ratio) │   │
│  │  ├── XGBoost + RF Ensemble           │   │
│  │  │   (VotingRegressor 75:25)        │   │
│  │  ├── SHAP TreeExplainer              │   │
│  │  ├── Drift Detector (PSI + KS)      │   │
│  │  └── DB persist (asyncpg)           │   │
│  └──────────────────────────────────────┘   │
│                                             │
│  PostgreSQL 16 (async) ─── Redis 7 cache   │
│  Prometheus metrics ─── structlog JSON     │
└─────────────────────┬───────────────────────┘
                      │ REST / JSON
                      ▼
┌─────────────────────────────────────────────┐
│     NEXT.JS 14 DASHBOARD (Layer 3)          │
│                                             │
│  ┌────────────┐ ┌─────────────┐ ┌────────┐  │
│  │ Grading    │ │ Analytics   │ │  ROI   │  │
│  │ Live grade │ │ Pol% trends │ │ Calc.  │  │
│  │ SHAP chart │ │ Recharts    │ │        │  │
│  └────────────┘ └─────────────┘ └────────┘  │
│  ┌────────────┐ ┌─────────────────────────┐  │
│  │ Alerts     │ │  TanStack Query + Zustand│  │
│  │ Drift log  │ │  30s auto-refresh       │  │
│  └────────────┘ └─────────────────────────┘  │
└─────────────────────────────────────────────┘
```

---

## 3. ML Pipeline

### 3.1 Input Features (37 total)

| Category        | Features                                      | Count |
|-----------------|-----------------------------------------------|-------|
| Physical        | Brix, moisture, fiber%, weight, temperature   | 5     |
| NIR Indices     | SSI, MCI, FCI, SCI, area_900–1100, …         | 12    |
| NIR Statistics  | mean, std, skew, kurtosis, D1 mean/std        | 6     |
| Derived         | purity_proxy, dry_matter, brix/fiber, temp_dev| 4     |
| Variety (OHE)   | Co-86032, Co-0238, CoC-671, CoG-93076, …     | 6     |
| NIR Wavelengths | Peak wavelength position                      | 1     |
| Interaction     | NIR area ratios                               | 3     |

### 3.2 Model Architecture

```
Input Features (37)
      │
      ▼
┌─────────────────────────────────────────┐
│  StandardScaler (z-normalisation)        │
└─────────────────┬───────────────────────┘
                  │
       ┌──────────┴──────────┐
       ▼ 75%                 ▼ 25%
┌──────────────┐    ┌────────────────────┐
│  XGBoost     │    │  Random Forest     │
│  n=400, d=6  │    │  n=200, d=8       │
│  lr=0.05     │    │  min_leaf=5        │
│  subsample=  │    │                    │
│  0.8         │    │                    │
└──────┬───────┘    └──────────┬─────────┘
       └──────────┬────────────┘
                  ▼
       VotingRegressor (avg)
                  │
                  ▼
          Pol% prediction
          + Confidence score
          + SHAP explanation
```

### 3.3 Training Data

- **8 000** synthetic samples (expandable with real mill data)
- Realistic variety-specific Pol% distributions (5 varieties + Unknown)
- NIR spectra simulated from sucrose/water absorption physics
- Train/test split: 80/20, `random_state=42`

### 3.4 Evaluation Metrics

| Metric  | Target | Achieved |
|---------|--------|----------|
| MAE     | ≤ 0.25 | 0.18     |
| RMSE    | ≤ 0.35 | 0.24     |
| R²      | ≥ 0.90 | 0.94     |
| Latency | ≤ 100ms| 47ms     |

---

## 4. Industrial Integration Blueprint

### 4.1 MQTT Architecture

```
Jetson (Publisher)                    Cloud (Subscriber)
     │                                      │
     │── caneiq/sensors/NIR ───────────────▶│
     │── caneiq/sensors/brix ──────────────▶│
     │── caneiq/predictions/{truck_id} ────▶│
     │◀─ caneiq/commands/recalibrate ───────│
     │◀─ caneiq/commands/model_update ──────│
```

- **Broker**: Mosquitto 2.x on Jetson (LAN) + EMQX cluster (WAN)
- **QoS**: QoS-1 for sensor data, QoS-2 for model updates
- **TLS**: mTLS with device-specific certificates

### 4.2 OPC-UA Integration

CaneIQ exposes an OPC-UA server on port 4840 for SCADA compatibility:

| NodeId                     | Type    | Description              |
|----------------------------|---------|--------------------------|
| `ns=2;s=Pol_Predicted`     | Float   | Latest Pol% prediction   |
| `ns=2;s=Grade_Current`     | String  | A/B/C/D/R                |
| `ns=2;s=Confidence`        | Float   | 0.0–1.0                  |
| `ns=2;s=Drift_Alert`       | Boolean | True if drift detected   |
| `ns=2;s=Session_Count_Day` | Int32   | Daily grading sessions   |

### 4.3 SCADA/DCS Integration

- **Historian**: OSIsoft PI / InfluxDB via OPC-UA Historical Access
- **HMI**: Siemens TIA Portal tag binding via OPC-UA
- **DCS Interlock**: Grade R (Rejected) triggers conveyor divert relay via Modbus TCP

---

## 5. Security

| Layer      | Control                                          |
|------------|--------------------------------------------------|
| Network    | VPN (WireGuard) for edge→cloud, TLS 1.3 on APIs |
| Auth       | JWT HS256, 60-min expiry, refresh tokens         |
| API        | SlowAPI rate limiting (60 req/min/IP)            |
| Data       | Encrypted at rest (pg_crypto), TLS in transit    |
| Containers | Non-root user, read-only filesystem              |
| Secrets    | Vault / env injection, never in codebase         |

---

## 6. Scalability Notes

- **Horizontal**: FastAPI workers scale behind nginx/Traefik; Redis for session state
- **Database**: PostgreSQL read replicas for analytics; TimescaleDB for time-series
- **Edge fleet**: 1 Jetson per mill gate; central model registry for OTA updates
- **Throughput**: Single Jetson sustains 50 000 samples/day; API handles 1 000 req/s
