# Deployment

The system has two processes: the **Next.js web app** and the **Python forensics engine**
(FastAPI + ONNX Runtime on CPU). They can run in one container (root `Dockerfile`) or two
(`docker-compose.yml`).

## 0. Models

Both trained models are committed in `forensics-engine/weights/`: the PyTorch checkpoints
(`forensicnet.pt`, `facenet_df.pt`) and their ONNX exports (`forensicnet.onnx`, `facenet_df.onnx`).
The server loads the `.onnx` files, so it needs no PyTorch. After retraining, re-export with:

```bash
cd forensics-engine
pip install -r requirements-train.txt
python -m forensics_engine.export_onnx weights/forensicnet.pt weights/forensicnet.onnx
python -m forensics_engine.export_onnx weights/facenet_df.pt  weights/facenet_df.onnx
```

## Option A — Render free tier (recommended)

Measured memory: engine about 210 MB idle and 300 MB peak; web app about 110 MB. That fits the free
512 MB instance.

1. render.com → sign up with GitHub.
2. **New → Blueprint** → choose this repository → **Apply**. Render reads `render.yaml`
   (one free Docker web service plus the memory-saving settings below).
3. The first build takes about 10–15 minutes. The site is then at `https://ai-media-forensics.onrender.com`
   (or a similar name).

Free-tier behaviour:
- The service sleeps after 15 minutes without visitors. The next visit wakes it in about a minute,
  and the engine shows as *offline* for a few more seconds while the models load.
- The free CPU is small, so an analysis takes a few seconds.
- There is no persistent disk, so the history resets when the service restarts.

## Option B — any VPS / local machine

```bash
docker compose up --build -d        # web on :3000, engine internal on :8000
```

## Option C — without Docker

```bash
# engine
cd forensics-engine && pip install -r requirements.txt && uvicorn app:app --host 0.0.0.0 --port 8000
# web
npm ci && npm run build && FORENSICS_ENGINE_URL=http://127.0.0.1:8000 npm start
```

Hugging Face Spaces also runs the root `Dockerfile` (port 7860), but creating Docker Spaces now
requires a paid Hugging Face plan.

## Environment variables

| Variable | Used by | Default | Purpose |
|---|---|---|---|
| `FORENSICS_ENGINE_URL` | web | `http://127.0.0.1:8000` | where the engine listens |
| `DATA_DIR` | web | `./data` | JSON database + stored uploads |
| `FORENSICNET_WEIGHTS` / `FACENET_WEIGHTS` | engine | `weights/*.onnx` (else `*.pt`) | model paths |
| `FORENSICNET_URL` / `FACENET_URL` | engine | – | download a model at start-up if missing |
| `FORENSICS_BACKEND` | engine | – | `torch` forces the PyTorch checkpoints |
| `ORT_THREADS` | engine | `2` | ONNX Runtime threads |
| `MAX_ANALYSIS_SIDE` | engine | `2048` | resolution cap for the classical checks (Render: 1280) |
| `MAX_VIDEO_PIXELS` | engine | unlimited | reject larger videos (Render: 1080p) |
| `MAX_UPLOAD_MB` | engine | `100` | upload limit |
| `CORS_ORIGINS` | engine | `http://localhost:3000` | only needed if the browser calls the engine directly |

## Why not Vercel only?

Vercel's serverless functions have a read-only filesystem, so uploads and the JSON store would fail,
and the engine is a long-running Python server. You *can* host only the web app on Vercel and point
`FORENSICS_ENGINE_URL` at an engine running elsewhere, but history would still need a writable store.
