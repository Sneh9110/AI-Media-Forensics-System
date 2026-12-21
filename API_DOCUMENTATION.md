# API Documentation (v2)

Base URL: `http://localhost:3000` (web app). The Python engine listens on `:8000` and is normally
called only by the web app.

## POST /api/analyze

Upload one file (`multipart/form-data`, field `file`). Images: JPEG, PNG, WebP ≤ 20 MB.
Videos: MP4, MOV, AVI, WebM ≤ 100 MB. The request waits for the engine (≈1–5 s for an image
on CPU, longer for video) and returns the stored analysis.

```bash
curl -F "file=@photo.jpg" http://localhost:3000/api/analyze
```

```json
{
  "id": "5cb80694-0f90-411d-83eb-fa1db324ebe8",
  "status": "completed",
  "result": {
    "id": "5cb80694-…",
    "fileName": "photo.jpg",
    "analysisStatus": "completed",
    "authenticity": {
      "prediction": "synthetic",
      "confidence": 0.93,
      "syntheticProbability": 0.93,
      "modelVersion": "engine-2.0.0"
    },
    "heatmapData": [[0.1, 0.4, "…32×32…"]],
    "heatmapSource": "gradcam",
    "mediaPath": "uploads/5cb80694-….jpg",
    "metadata": { "md5": "…", "sha256": "…", "dimensions": { "width": 1024, "height": 1024 } },
    "forensics": { "…": "full engine report, see below" }
  }
}
```

Errors: `400` (no file / unsupported type / too large), `503` (engine unreachable),
`415` (engine cannot read the media), `502` (engine error). On error the analysis is stored
with `analysisStatus: "failed"` and an `error` message.

## Engine report (`result.forensics`, or `POST :8000/analyze`)

| Field | Type | Meaning |
|---|---|---|
| `prediction` | `real` \| `synthetic` \| `uncertain` | final verdict |
| `confidence` | 0–1 | max(P, 1−P) of the final probability |
| `synthetic_probability` | 0–1 \| null | max(image model, face model); null if no model is loaded |
| `scores.ai_generation` | 0–1 \| null | ForensicNet, averaged over tiles |
| `scores.face_deepfake` | 0–1 \| null | highest FaceNet-DF score over detected faces |
| `scores.ela_inconsistency` | 0–1 | variation of Error-Level-Analysis error between blocks |
| `scores.noise_inconsistency` | 0–1 | variation of the sensor-noise residual between blocks |
| `scores.noise_residual_level` | float | median residual std (very low → smooth / synthetic) |
| `scores.spectral_peaks` | int | isolated FFT spikes (up-sampling / checkerboard artefacts) |
| `scores.metadata_ai_signature` | bool | an AI-generator tag was found in metadata |
| `scores.manipulation_heuristic` | 0–1 | mean of ELA and noise inconsistency (heuristic, not learned) |
| `heatmap` | `{source, grid}` | 32×32 Grad-CAM (or ELA map if no model) |
| `faces` | list | face boxes and per-face probabilities |
| `evidence` | string[] | human-readable findings |
| `metadata` | object | format, size, EXIF camera fields, JPEG quality estimate, signatures |
| `ela`, `noise`, `frequency` | objects | raw measurements (incl. 128-bin radial spectrum) |
| `models` | object | which models are loaded, architecture, calibration temperature, training metrics |
| `video` | object | (video only) fps, duration, per-frame scores |
| `timings_ms` | object | time per pipeline step |
| `file` | object | name, type, size, md5, sha256 |

## Other endpoints

| Method | Path | Returns |
|---|---|---|
| `GET` | `/api/analyses` | list of analyses, newest first (report omitted) |
| `GET` | `/api/analyses/:id` | one analysis with full report |
| `DELETE` | `/api/analyses/:id` | `{ deleted: true }` |
| `GET` | `/api/status/:id` | `{ status, progress, authenticity }` |
| `GET` | `/api/media/:id` | the stored uploaded file |
| `GET` | `/api/stats` | totals, verdict counts, average confidence / time, activity per day |
| `GET` | `/api/engine/health` | `{ ok, engineUrl, data: { engine_version, models } }` |
| `PATCH` | `/api/analyze` | `{ analysisId, feedback, groundTruth }` – store user feedback for retraining |
| `GET` | `:8000/health` | engine status and model info |
