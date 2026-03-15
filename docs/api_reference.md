# CaneIQ API Reference

Base URL: `http://localhost:8000`
API version: `v1`
Auth: `Bearer <JWT>` (header)

---

## POST /api/v1/grading/predict

Predict Pol% and quality grade from sensor readings.

**Request Body**
```json
{
  "truck_id": "TRK-001",
  "farmer_id": "FRM-042",
  "variety": "Co-86032",
  "brix": 18.2,
  "moisture": 72.5,
  "fiber_percentage": 13.1,
  "weight_tonnes": 25.0,
  "temperature": 31.5,
  "nir_spectrum": [0.12, 0.14, ...]
}
```

**Response 200**
```json
{
  "session_id": "550e8400-e29b-41d4-a716-446655440000",
  "truck_id": "TRK-001",
  "pol_percentage": 16.42,
  "grade": "B",
  "confidence": 0.91,
  "confidence_band": "HIGH",
  "shap_explanation": {
    "feature_names": ["brix", "ssi", "moisture", ...],
    "shap_values": [0.82, 0.34, -0.21, ...],
    "base_value": 15.51,
    "predicted_value": 16.42
  },
  "processing_time_ms": 47.2,
  "model_version": "v1.0.0",
  "recommendations": ["Harvest timing is optimal for current variety."],
  "alerts": [],
  "created_at": "2024-06-01T08:23:11.453Z"
}
```

---

## GET /api/v1/analytics/trends

Returns Pol% time-series trends.

**Query Parameters**
| Param  | Type   | Default | Description             |
|--------|--------|---------|-------------------------|
| period | string | daily   | hourly / daily / weekly |
| days   | int    | 30      | Look-back window        |

**Response 200**
```json
{
  "period": "daily",
  "days": 30,
  "data_points": [
    {
      "timestamp": "2024-05-01T00:00:00Z",
      "avg_pol": 15.82,
      "min_pol": 12.1,
      "max_pol": 18.9,
      "session_count": 142
    }
  ],
  "overall_avg_pol": 15.74,
  "total_sessions": 4260
}
```

---

## POST /api/v1/roi/calculate

Calculate financial ROI of CaneIQ deployment.

**Request Body**
```json
{
  "daily_trucks": 200,
  "avg_weight_tonnes": 25.0,
  "cane_price_per_tonne": 45.0,
  "manual_grading_cost_per_truck": 2.5,
  "baseline_pol_error": 0.45,
  "days": 365
}
```

**Response 200**
```json
{
  "roi_percentage": 287.4,
  "total_roi": 71850.0,
  "revenue_gain_total": 55687.5,
  "manual_grading_cost_saved": 182500.0,
  "payback_days": 47,
  "annual_projected_gain": 71850.0
}
```

---

## GET /api/v1/alerts/

List alerts with filtering.

**Query Parameters**
| Param       | Type    | Description                        |
|-------------|---------|------------------------------------|
| page        | int     | Page number (default: 1)           |
| page_size   | int     | Items per page (default: 20)       |
| severity    | string  | LOW / MEDIUM / HIGH / CRITICAL     |
| is_resolved | boolean | Filter by resolution status        |

**Response 200**
```json
{
  "total": 3,
  "alerts": [
    {
      "id": "...",
      "alert_type": "DRIFT_DETECTED",
      "severity": "HIGH",
      "title": "Data drift in brix feature",
      "message": "PSI=0.23 exceeds threshold 0.20.",
      "is_resolved": false,
      "created_at": "2024-06-01T07:00:00Z"
    }
  ]
}
```

---

## GET /health

System health check.

**Response 200**
```json
{
  "status": "healthy",
  "version": "1.0.0",
  "environment": "production",
  "database": "healthy",
  "redis": "healthy",
  "model_loaded": true,
  "uptime_seconds": 86412.5
}
```

---

## Error Responses

| Code | Meaning                    |
|------|----------------------------|
| 400  | Bad request / invalid ID   |
| 422  | Validation error            |
| 429  | Rate limit exceeded         |
| 500  | Internal server error       |

All errors return: `{"detail": "message", "type": "ErrorClass"}`
