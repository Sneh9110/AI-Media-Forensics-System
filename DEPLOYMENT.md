# Deployment

The system has two processes: the **Next.js web app** and the **Python forensics engine**
(FastAPI + PyTorch, CPU is fine). They can run in one container (root `Dockerfile`) or two
(`docker-compose.yml`).

## 0. Get the weights

Train with the Kaggle notebooks (see README → Training) and either

- copy `forensicnet.pt` and `facenet_df.pt` into `forensics-engine/weights/` before building, or
- upload them as assets of a GitHub Release (e.g. tag `v2.0.0`) and set
  `FORENSICNET_URL` / `FACENET_URL` to the asset URLs; the engine downloads them on start-up.

Without weights the app still runs and shows classical evidence with an "uncertain" verdict.

## Option A — Hugging Face Spaces (free, recommended)

Free CPU Spaces have 2 vCPU / 16 GB RAM, which is plenty for EfficientNet-B0 inference.

1. huggingface.co → **New Space** → SDK **Docker** → *Blank* → hardware *CPU basic (free)*.
2. Push this repository to the Space (it is a git repo):
   ```bash
   git remote add space https://huggingface.co/spaces/<user>/ai-media-forensics
   git push space v2-deep-learning:main
   ```
3. Put this front-matter at the **top of the Space's README.md** (Spaces reads it):
   ```yaml
   ---
   title: AI Media Forensics
   emoji: 🔍
   colorFrom: blue
   colorTo: red
   sdk: docker
   app_port: 7860
   ---
   ```
4. *Settings → Variables*: add `FORENSICNET_URL` and `FACENET_URL` (or commit the weights with Git LFS).
5. The Space builds the root `Dockerfile` and serves the app on port 7860.

Note: Space storage is ephemeral — the analysis history resets when the Space restarts.
Enable *Persistent storage* and set `DATA_DIR=/data` to keep it.

## Option B — Render / Railway

1. New **Web Service** → connect the GitHub repo → environment **Docker** (root `Dockerfile`).
2. Env vars: `PORT=7860` (Render sets `PORT` itself; the container respects it), `FORENSICNET_URL`, `FACENET_URL`.
3. Instance with ≥ 2 GB RAM (PyTorch + model ≈ 1 GB).
4. Optional disk mounted at `/data` for persistent history.

## Option C — any VPS / local machine

```bash
docker compose up --build -d        # web on :3000, engine internal on :8000
```
Weights are read from `forensics-engine/weights/` (mounted as a volume).

## Option D — without Docker

```bash
# engine
cd forensics-engine && pip install -r requirements.txt && uvicorn app:app --host 0.0.0.0 --port 8000
# web
npm ci && npm run build && FORENSICS_ENGINE_URL=http://127.0.0.1:8000 npm start
```

## Environment variables

| Variable | Used by | Default | Purpose |
|---|---|---|---|
| `FORENSICS_ENGINE_URL` | web | `http://127.0.0.1:8000` | where the engine listens |
| `DATA_DIR` | web | `./data` | JSON database + stored uploads |
| `FORENSICNET_WEIGHTS` / `FACENET_WEIGHTS` | engine | `forensics-engine/weights/*.pt` | checkpoint paths |
| `FORENSICNET_URL` / `FACENET_URL` | engine | – | download checkpoints at start-up if missing |
| `CORS_ORIGINS` | engine | `http://localhost:3000` | only needed if the browser calls the engine directly |
| `MAX_UPLOAD_MB` | engine | `100` | upload limit |

## Why not Vercel only?

Vercel's serverless functions cannot run PyTorch models of this size and their filesystem is
read-only, so uploads and the JSON store would fail. You *can* host only the web app on Vercel and
point `FORENSICS_ENGINE_URL` at an engine running on HF Spaces / Render, but history would still
need a writable store.
