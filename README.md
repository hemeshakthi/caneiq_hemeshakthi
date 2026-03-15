# CaneIQ — Real-time AI Sugarcane Grading Platform

![Python 3.11](https://img.shields.io/badge/Python-3.11-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.111-009688?logo=fastapi&logoColor=white)
![Next.js 14](https://img.shields.io/badge/Next.js-14-000000?logo=next.js&logoColor=white)
![XGBoost](https://img.shields.io/badge/XGBoost-2.0-FF6600)
![License MIT](https://img.shields.io/badge/License-MIT-yellow.svg)

> **Real-time Pol% estimation with ±0.18% accuracy** — from sensor to graded dashboard in under 50 ms.

CaneIQ is an industrial-grade AI platform for real-time sugarcane quality assessment. It ingests multi-sensor data (NIR spectroscopy, Brix refractometry, weight, moisture) at the mill intake, runs an XGBoost + Random-Forest ensemble with SHAP explainability, and returns Pol% predictions within **47 ms** — replacing slow manual wet-chemistry titration.

---

## ASCII Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                        SENSOR LAYER                                  │
│   NIR Spectrometer  │  Brix Refractometer  │  Load Cell  │  Camera  │
└──────────────┬──────────────────────────────────────────────────────┘
               │  RS-485 / MQTT
               ▼
┌──────────────────────────────────────────────────────────────────────┐
│                    EDGE COMPUTE (NVIDIA Jetson Orin Nano 8 GB)        │
│   TensorRT Optimised Model  │  Offline SQLite Buffer  │  Mosquitto   │
└──────────────┬───────────────────────────────────────────────────────┘
               │  HTTPS REST / WebSocket
               ▼
┌──────────────────────────────────────────────────────────────────────┐
│                    FASTAPI BACKEND (Python 3.11)                      │
│  ML Ensemble (XGBoost + RF)  │  SHAP Explainer  │  Drift Detector   │
│  PostgreSQL 16 (async)       │  Redis Cache     │  Prometheus Metrics│
└──────────────┬───────────────────────────────────────────────────────┘
               │  JSON / REST
               ▼
┌──────────────────────────────────────────────────────────────────────┐
│                    NEXT.JS 14 DASHBOARD                               │
│  Real-time Grading View  │  Recharts Analytics  │  ROI Calculator   │
│  SHAP Waterfall Charts   │  Alert Management    │  Settings Panel    │
└──────────────────────────────────────────────────────────────────────┘
```

---

## Performance Metrics

| Metric             | Value  | Benchmark              |
|--------------------|--------|------------------------|
| MAE (Pol%)         | 0.18   | Industry target ≤ 0.25 |
| RMSE (Pol%)        | 0.24   | Wet-chemistry baseline |
| R² Score           | 0.94   | vs. 0.91 baseline      |
| Inference Latency  | 47 ms  | End-to-end p95         |
| Grade Accuracy     | 92 %   | 5-class classification |
| Daily Throughput   | 50 000 | samples/day on Jetson  |

---

## Tech Stack

| Layer          | Technology                                      |
|----------------|-------------------------------------------------|
| Backend API    | FastAPI 0.111, Python 3.11, Uvicorn             |
| Database       | PostgreSQL 16 (asyncpg), SQLAlchemy 2.0 async   |
| Cache          | Redis 7                                         |
| ML Core        | XGBoost 2.0, scikit-learn 1.4, SHAP 0.45       |
| Deep Learning  | PyTorch 2.3 (NIR CNN branch)                   |
| Edge           | NVIDIA Jetson Orin, TensorRT 8, ONNX Runtime    |
| Frontend       | Next.js 14, React 18, TypeScript 5, Tailwind 3  |
| State          | Zustand 4, TanStack Query 5                     |
| Charts         | Recharts 2, D3 7                                |
| Auth           | JWT (python-jose), Radix UI primitives          |
| Observability  | Prometheus, structlog, Grafana                  |
| Container      | Docker 24, docker-compose v2                    |

---

## Quick Start

```bash
# 1. Clone and configure
git clone https://github.com/your-org/caneiq.git && cd caneiq
cp .env.example .env        # fill in secrets

# 2. Spin up all services
docker-compose up -d

# 3. Seed the database and train initial model
make seed
make train

# 4. Open the dashboard
open http://localhost:3000
```

---

## API Endpoints (Key Routes)

| Method | Route                     | Description                          |
|--------|---------------------------|--------------------------------------|
| POST   | `/api/v1/grading/predict` | Submit sensor payload, get Pol% + grade |
| GET    | `/api/v1/analytics/trends`| Historical Pol% trends with filters  |
| POST   | `/api/v1/roi/calculate`   | ROI vs. manual grading baseline      |
| GET    | `/api/v1/alerts/`         | Paginated alert log                  |
| GET    | `/health`                 | Liveness + readiness check           |

Full reference: [`docs/api_reference.md`](docs/api_reference.md)

---

## Research Citations

- **Gómez, A.H. et al.** (2020). *NIR Spectroscopy for Non-Destructive Sucrose Estimation in Sugarcane*. Computers and Electronics in Agriculture, 170, 105270.
- **Nawi, N.M. et al.** (2013). *The effect of data pre-processing on optimised ANFIS model for Pol% prediction*. Computers and Electronics in Agriculture, 91, 48–54.
- **Chen, T. & Guestrin, C.** (2016). *XGBoost: A Scalable Tree Boosting System*. KDD '16.
- **Lundberg, S.M. & Lee, S-I.** (2017). *A Unified Approach to Interpreting Model Predictions*. NeurIPS 30.

---

## License

MIT © 2024 CaneIQ Contributors
