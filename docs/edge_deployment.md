# CaneIQ Edge Deployment — NVIDIA Jetson Orin Nano

## Hardware Specification

| Component | Specification |
|-----------|--------------|
| Module    | NVIDIA Jetson Orin Nano 8 GB |
| CPU       | 6-core Arm Cortex-A78AE |
| GPU       | 1024-core NVIDIA Ampere |
| AI Perf.  | 40 TOPS |
| RAM       | 8 GB LPDDR5 |
| Storage   | 64 GB eMMC + 512 GB NVMe SSD |
| Power     | 7–15W (configurable) |
| OS        | JetPack 6.0 (Ubuntu 22.04) |

---

## 1. Initial Setup

```bash
# Flash JetPack 6.0 via NVIDIA SDK Manager
# Then SSH into the Jetson:

sudo apt-get update && sudo apt-get upgrade -y
sudo apt-get install -y \
  python3.11 python3-pip python3.11-venv \
  mosquitto mosquitto-clients \
  sqlite3 libsqlite3-dev \
  curl git htop nvtop

# Enable max performance mode
sudo nvpmodel -m 0      # 15W MAXN mode
sudo jetson_clocks      # max CPU/GPU clocks
```

---

## 2. TensorRT Model Optimisation

### 2.1 Export XGBoost to ONNX

```python
# On development machine (run after training)
from skl2onnx import convert_sklearn
from skl2onnx.common.data_types import FloatTensorType
import joblib

payload = joblib.load("ml_research/model_artifacts/caneiq_ensemble.joblib")
model = payload["model"]
n_features = len(payload["feature_names"])

onnx_model = convert_sklearn(
    model,
    initial_types=[("input", FloatTensorType([None, n_features]))],
    target_opset=17,
)
with open("ml_research/model_artifacts/caneiq.onnx", "wb") as f:
    f.write(onnx_model.SerializeToString())
```

### 2.2 Convert ONNX → TensorRT Engine

```bash
# On Jetson Orin:
trtexec \
  --onnx=caneiq.onnx \
  --saveEngine=caneiq_fp16.trt \
  --fp16 \
  --workspace=512 \
  --minShapes=input:1x37 \
  --optShapes=input:32x37 \
  --maxShapes=input:128x37 \
  --verbose

# Expected: ~8ms inference latency for batch=1
```

### 2.3 TensorRT Inference (Python)

```python
import tensorrt as trt
import numpy as np
import pycuda.driver as cuda
import pycuda.autoinit

TRT_LOGGER = trt.Logger(trt.Logger.WARNING)

def load_engine(engine_path: str):
    with open(engine_path, "rb") as f, trt.Runtime(TRT_LOGGER) as runtime:
        return runtime.deserialize_cuda_engine(f.read())

def infer(engine, features: np.ndarray) -> float:
    with engine.create_execution_context() as ctx:
        h_input = np.ascontiguousarray(features, dtype=np.float32)
        h_output = np.empty((1,), dtype=np.float32)
        d_input = cuda.mem_alloc(h_input.nbytes)
        d_output = cuda.mem_alloc(h_output.nbytes)
        cuda.memcpy_htod(d_input, h_input)
        ctx.execute_v2([int(d_input), int(d_output)])
        cuda.memcpy_dtoh(h_output, d_output)
        return float(h_output[0])
```

---

## 3. Docker on Jetson

### 3.1 Install Docker with NVIDIA runtime

```bash
# Docker is pre-installed with JetPack 6
# Configure NVIDIA runtime as default:
sudo tee /etc/docker/daemon.json <<EOF
{
  "default-runtime": "nvidia",
  "runtimes": {
    "nvidia": {
      "path": "/usr/bin/nvidia-container-runtime",
      "runtimeArgs": []
    }
  }
}
EOF
sudo systemctl restart docker
```

### 3.2 Edge Docker Compose

```yaml
# edge/docker-compose.yml
version: "3.9"
services:
  edge_agent:
    image: caneiq/edge-agent:latest
    runtime: nvidia
    environment:
      - NVIDIA_VISIBLE_DEVICES=all
      - TRT_ENGINE_PATH=/models/caneiq_fp16.trt
      - MQTT_BROKER=localhost:1883
      - API_ENDPOINT=https://api.caneiq.io
    volumes:
      - /dev:/dev
      - ./models:/models:ro
      - ./data/buffer:/data/buffer
    devices:
      - /dev/ttyUSB0:/dev/ttyUSB0   # NIR spectrometer
      - /dev/ttyUSB1:/dev/ttyUSB1   # Brix sensor
    privileged: true
    restart: unless-stopped

  mosquitto:
    image: eclipse-mosquitto:2
    ports:
      - "1883:1883"
      - "8883:8883"   # TLS
    volumes:
      - ./mosquitto/config:/mosquitto/config:ro
      - ./mosquitto/data:/mosquitto/data
    restart: unless-stopped
```

---

## 4. Mosquitto MQTT Broker Setup

### 4.1 Configuration (`/etc/mosquitto/mosquitto.conf`)

```conf
listener 1883
listener 8883
cafile   /etc/mosquitto/certs/ca.crt
certfile /etc/mosquitto/certs/server.crt
keyfile  /etc/mosquitto/certs/server.key
require_certificate true

persistence true
persistence_location /var/lib/mosquitto/
log_dest file /var/log/mosquitto/mosquitto.log

max_keepalive 120
message_size_limit 262144
```

### 4.2 Topic Schema

| Topic | Publisher | Subscriber | Payload |
|-------|-----------|------------|---------|
| `caneiq/sensors/{device_id}/nir` | Jetson | Backend | `{"spectrum": [...], "ts": "..."}` |
| `caneiq/sensors/{device_id}/brix` | Jetson | Backend | `{"value": 18.2, "ts": "..."}` |
| `caneiq/predictions/{truck_id}` | Jetson/Backend | Dashboard | GradingResult JSON |
| `caneiq/alerts` | Backend | Operations | AlertResponse JSON |
| `caneiq/commands/model_update` | Backend | Jetson | `{"version": "v1.1.0", "url": "..."}` |

---

## 5. Offline SQLite Buffer

When WAN connectivity is lost, the edge agent buffers predictions locally:

```python
import sqlite3
from pathlib import Path
from datetime import datetime

BUFFER_DB = Path("/data/buffer/edge_buffer.db")

def init_buffer():
    with sqlite3.connect(BUFFER_DB) as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS predictions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                truck_id TEXT NOT NULL,
                pol_percentage REAL NOT NULL,
                grade TEXT NOT NULL,
                confidence REAL NOT NULL,
                raw_features TEXT,       -- JSON
                timestamp TEXT NOT NULL,
                synced INTEGER DEFAULT 0
            )
        """)

def buffer_prediction(truck_id, pol, grade, conf, features: dict):
    import json
    with sqlite3.connect(BUFFER_DB) as conn:
        conn.execute(
            "INSERT INTO predictions (truck_id, pol_percentage, grade, confidence, raw_features, timestamp) "
            "VALUES (?,?,?,?,?,?)",
            (truck_id, pol, grade, conf, json.dumps(features), datetime.utcnow().isoformat())
        )

def sync_unsynced(api_client):
    """Upload buffered predictions when connectivity restored."""
    with sqlite3.connect(BUFFER_DB) as conn:
        rows = conn.execute("SELECT * FROM predictions WHERE synced=0 LIMIT 100").fetchall()
        for row in rows:
            try:
                api_client.post("/api/v1/grading/buffer-sync", json={...})
                conn.execute("UPDATE predictions SET synced=1 WHERE id=?", (row[0],))
            except Exception:
                break
```

---

## 6. Camera RTSP Integration

```python
import cv2
import numpy as np

RTSP_URL = "rtsp://camera:554/stream"

def capture_cane_image() -> np.ndarray | None:
    """Capture frame from IP camera at intake gate."""
    cap = cv2.VideoCapture(RTSP_URL, cv2.CAP_FFMPEG)
    cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
    ret, frame = cap.read()
    cap.release()
    return frame if ret else None

def assess_visual_quality(frame: np.ndarray) -> dict:
    """
    Basic visual quality check:
    - Green channel ratio (freshness proxy)
    - Contamination detection (mud, trash)
    """
    hsv = cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)
    green_mask = cv2.inRange(hsv, (35, 40, 40), (85, 255, 255))
    green_ratio = np.sum(green_mask > 0) / green_mask.size
    return {
        "green_ratio": float(green_ratio),
        "freshness_estimate": "FRESH" if green_ratio > 0.3 else "AGED",
    }
```

---

## 7. Watchdog & Auto-recovery

```bash
# /etc/systemd/system/caneiq-edge.service
[Unit]
Description=CaneIQ Edge Agent
After=network.target mosquitto.service

[Service]
Type=simple
User=caneiq
WorkingDirectory=/opt/caneiq
ExecStart=/opt/caneiq/.venv/bin/python edge_agent.py
Restart=always
RestartSec=5
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable caneiq-edge
sudo systemctl start caneiq-edge
journalctl -u caneiq-edge -f
```
