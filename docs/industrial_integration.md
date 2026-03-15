# CaneIQ — Industrial Integration Guide

## 1. Integration Overview

CaneIQ is designed for seamless integration with existing mill SCADA, DCS, and ERP systems via industry-standard protocols.

## 2. Protocol Support Matrix

| Protocol  | Direction        | Use Case                          | Port  |
|-----------|------------------|-----------------------------------|-------|
| MQTT 3.1.1| Bidirectional    | Edge sensor telemetry             | 1883/8883 |
| OPC-UA    | Bidirectional    | SCADA/HMI integration             | 4840  |
| Modbus TCP| Output only      | DCS interlock signals             | 502   |
| REST/HTTP  | Bidirectional    | ERP/LIMS integration              | 8000  |
| WebSocket | Server→Client    | Real-time dashboard streaming     | 8000  |

## 3. SCADA Integration

### Siemens TIA Portal
- Import CaneIQ OPC-UA address space XML
- Map `ns=2;s=Pol_Predicted` to HMI numeric display
- Map `ns=2;s=Drift_Alert` to alarm group

### Wonderware (AVEVA)
- Use OPC-UA connector, server: `opc.tcp://jetson-ip:4840`
- Tag: `CaneIQ.Pol_Current` → gauge trend

## 4. ERP/LIMS Integration

### REST Webhook (push)
Configure CaneIQ to POST grading results to your LIMS:

```json
POST https://your-lims.mill.com/api/v1/samples
Authorization: Bearer <LIMS_API_KEY>
{
  "sample_id": "TRK-001-2024-06-01",
  "pol_ai": 16.42,
  "grade": "B",
  "confidence": 0.91,
  "timestamp": "2024-06-01T08:23:11Z"
}
```

### SAP MM Integration
- Use RFC_READ_TABLE or BAPI_MATERIAL_SAVEREPLICA
- Map grade → quality inspection lot
- Write Pol% to inspection characteristic `CANE_POL`

## 5. Modbus TCP Interlock

Grade outputs mapped to discrete output coils for conveyor control:

| Coil | Grade | Action              |
|------|-------|---------------------|
| 0001 | A     | Express lane divert |
| 0002 | B     | Standard processing |
| 0003 | C     | Standard processing |
| 0004 | D     | Delay for re-check  |
| 0005 | R     | Rejection divert    |

Holding register 40001 = Pol% × 100 (integer, e.g., 1642 = 16.42%)

## 6. Historian Integration

### OSIsoft PI
```
PI Tag: CANEIQ.POL_PERCENT    → Float32, compression deviation 0.01
PI Tag: CANEIQ.GRADE          → String8
PI Tag: CANEIQ.CONFIDENCE     → Float32
PI Tag: CANEIQ.DAILY_SESSIONS → Int32
```

### InfluxDB 2.x
```python
from influxdb_client import InfluxDBClient, Point
client = InfluxDBClient(url="http://influxdb:8086", token="...", org="mill")
write_api = client.write_api()
point = (Point("cane_grading")
         .tag("truck_id", truck_id)
         .tag("grade", grade)
         .field("pol_percentage", pol)
         .field("confidence", confidence))
write_api.write(bucket="caneiq", record=point)
```
