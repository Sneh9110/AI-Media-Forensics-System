# AI Media Forensics System

Detects **AI-generated images, GAN-generated faces and manipulated media** with fine-tuned deep
learning models, backed by signal-level forensics and Grad-CAM explanations.

**Live demo: https://ai-media-forensics-hkuv.onrender.com** (free instance: the first visit after a quiet
period takes about a minute to wake up)

> **v2.0** replaces the v1 prototype. In v1 the "detection" came from an external LLM agent that
> never saw the image pixels, an untrained CNN head and random-number heuristics. v2 is a full
> rebuild: real models trained on public datasets, measured on held-out test sets.

---

## What it does

Upload an image or video → the **forensics engine** (Python; models trained in PyTorch, served with ONNX Runtime) returns:

- **Verdict**: `real` / `synthetic` / `uncertain`, with a calibrated probability
- **ForensicNet score**: whole-image AI-generation probability (Stable Diffusion, Midjourney, DALL·E…)
- **FaceNet-DF score**: per-face probability that a face is GAN-generated
- **Grad-CAM heatmap**: which regions drove the model's decision, overlaid on the original
- **Signal forensics**: Error Level Analysis, sensor-noise residual consistency, FFT spectral peaks
- **Metadata evidence**: EXIF camera fields, editing software, AI-generator tags (e.g. Stable Diffusion `parameters` chunk)
- **Video**: 16 frames scored with both models and aggregated
- File hashes (MD5 / SHA-256), exportable JSON/CSV report

## Screenshots

| Home and upload | Report with Grad-CAM heatmap |
|---|---|
| ![Home page](docs/screenshots/home.png) | ![Analysis report](docs/screenshots/report.png) |
| **History** | **Method** |
| ![History](docs/screenshots/history.png) | ![Method page](docs/screenshots/method.png) |

*Screenshots were taken with an untrained placeholder model, so every score reads about 51% (inconclusive).
Replace them after training.*

## Architecture

```mermaid
flowchart LR
  U[Browser] --> W[Next.js 14 web app]
  W -- multipart upload --> E[FastAPI forensics engine]
  subgraph E[Forensics engine - Python]
    D[Decode + EXIF / AI-tag scan] --> C[Classical forensics<br/>ELA · noise residual · FFT peaks]
    D --> F[Face detection<br/>OpenCV Haar]
    F --> FN[FaceNet-DF<br/>EfficientNet-B0 + FFT]
    D --> T[Tiling 224px, native resolution]
    T --> IN[ForensicNet<br/>EfficientNet-B0 + FFT]
    IN --> G[Grad-CAM]
    IN & FN & C --> V[Decision + temperature-scaled confidence]
  end
  W --> DB[(JSON store + uploads)]
```

### Models

| Model | Network | Input | Trained on | Detects |
|---|---|---|---|---|
| **ForensicNet** | EfficientNet-B0 (ImageNet-pretrained, fine-tuned) + MLP on the azimuthally-averaged log-FFT spectrum, fused head | Up to 9 native-resolution 224×224 tiles, probabilities averaged | [AI-Generated Images vs Real Images](https://www.kaggle.com/datasets/tristanzhang32/ai-generated-images-vs-real-images) — 30k fake (Stable Diffusion, Midjourney, DALL·E) + 30k real (Pexels, Unsplash, WikiArt) | AI-generated images |
| **FaceNet-DF** | Same architecture, separate weights | Face crop (+30 % margin) resized to 256 | [140k Real and Fake Faces](https://www.kaggle.com/datasets/xhlulu/140k-real-and-fake-faces) — 70k real FFHQ + 70k StyleGAN faces | GAN-generated faces |

**Training recipe** (`forensics-engine/training/train_forensicnet.py`): AdamW with a lower LR on the
backbone, OneCycle schedule, mixed precision, random 224 crops at native resolution (no resizing —
it destroys generator artefacts), random JPEG re-compression (q 60–100) and blur so the model can't
learn the "PNG = fake, JPEG = real" shortcut (Wang et al., CVPR 2020), best checkpoint by validation
ROC-AUC, then **temperature scaling** on the validation set (Guo et al., 2017) so confidences are calibrated.

**Evaluation**: accuracy, precision, recall, F1, ROC-AUC and confusion matrix on a held-out test
split, plus two robustness tests: the test set re-compressed at JPEG quality 75, and downscaled by 50 %.
All numbers are written to `<model>_metrics.json` by the training run.

### Decision rule

```
P(synthetic) = max(ForensicNet, max over faces FaceNet-DF)
AI-generator tag in metadata      -> synthetic (decisive)
0.40 <= P <= 0.60                 -> uncertain   (no forced guess)
P > 0.60 -> synthetic,  P < 0.40  -> real
```
Without trained weights the engine still runs and returns classical evidence with an `uncertain` verdict.

## Results

Measured on held-out test images that were never used for training or model selection.

| Model | Test images | Accuracy | ROC-AUC | F1 | Precision | Recall | JPEG-75 accuracy | Resize-50 % accuracy |
|---|---|---|---|---|---|---|---|---|
| **ForensicNet** | 12,000 (6k real, 6k AI) | **94.35 %** | **0.987** | 0.944 | 0.941 | 0.947 | 94.03 % | 90.48 % |
| **FaceNet-DF** | 20,000 (10k real, 10k GAN faces) | **99.54 %** | **1.000** | 0.995 | 0.992 | 0.999 | 98.55 % | 97.81 % |

**ForensicNet**: trained on Kaggle (GPU T4 ×2) for 6 epochs, about 7 hours, on
[AI-Generated Images vs Real Images](https://www.kaggle.com/datasets/tristanzhang32/ai-generated-images-vs-real-images)
(43,200 train / 4,800 validation / 12,000 test). Calibration temperature 0.919.
Test confusion matrix: 5,641 true negatives, 359 false positives, 319 false negatives, 5,681 true positives.

![ForensicNet training curves](docs/results/forensicnet_curves.png)

Full numbers: [`docs/results/forensicnet_metrics.json`](docs/results/forensicnet_metrics.json).

**FaceNet-DF**: trained on Kaggle (GPU T4 ×2) for 4 epochs, about 40 minutes, on
[140k Real and Fake Faces](https://www.kaggle.com/datasets/xhlulu/140k-real-and-fake-faces)
(100,000 train / 20,000 validation / 20,000 test). Calibration temperature 1.041.
Test confusion matrix: 9,915 true negatives, 85 false positives, 7 false negatives, 9,993 true positives.

![FaceNet-DF training curves](docs/results/facenet_df_curves.png)

Full numbers: [`docs/results/facenet_df_metrics.json`](docs/results/facenet_df_metrics.json).

**Reading the face score:** 99.5 % is high because the task is narrow: aligned FFHQ photos against
StyleGAN2 faces from the same 1024 px pipeline. It says the network has learned StyleGAN's fingerprints,
not that it catches every face deepfake. Face swaps, newer diffusion-made faces and heavily processed
selfies are outside this test set. Compression and resizing cost 1–2 points, mostly as extra false positives.

**What the robustness tests show:** JPEG re-compression barely matters (−0.3 points), thanks to the
JPEG augmentation in training. Halving the resolution costs about 4 points, mostly by missing AI images
(recall 0.947 → 0.886), because resizing removes the fine traces the network uses.

**Known limitation found after training:** the dataset's real images are high-resolution modern stock
photos. On out-of-distribution real images (old scans, small 300–500 px pictures, microscopy) the model
gives false positives with scores around 0.6–0.7. Treat verdicts on such images with care. Adding older
and lower-resolution real photos to the training set is the main planned improvement.

## Quick start (local)

Requirements: Python 3.10+, Node 18+.

```bash
# 1. forensics engine
cd forensics-engine
python -m venv .venv && source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements.txt
# both trained models are already in forensics-engine/weights/
uvicorn app:app --port 8000

# 2. web app (new terminal, repo root)
npm install
cp .env.local.example .env.local
npm run dev            # http://localhost:3000
```

Or with Docker: `docker compose up --build` → http://localhost:3000

## Training (free Kaggle GPU)

1. Open [kaggle.com/code](https://www.kaggle.com/code) → **New Notebook** → *File → Import Notebook* →
   upload `forensics-engine/training/kaggle/train_forensicnet_kaggle.ipynb`.
2. *Add Input* → search **AI-Generated Images vs Real Images** (tristanzhang32) → Add.
3. *Settings* → Accelerator **GPU T4 ×2** (or P100), **Internet on** (phone-verified account needed).
4. **Save Version → Save & Run All (Commit)**. It runs in the background (~1–2 h); you can close the tab.
5. From the version's *Output* tab download `forensicnet.pt` (+ `forensicnet_metrics.json`, `forensicnet_curves.png`)
   into `forensics-engine/weights/`.
6. Repeat with `train_facenet_df_kaggle.ipynb` and the **140k Real and Fake Faces** dataset → `facenet_df.pt`.

The notebooks are generated from the source by `python training/build_kaggle_notebooks.py`, so they
embed exactly the same model and preprocessing code the server uses. Training can also run anywhere:

```bash
python forensics-engine/training/train_forensicnet.py --data /path/to/dataset --out weights --epochs 6
```
(any folder layout works as long as the path contains `real`/`fake` folder names; `train/val/test` splits are detected).

## Deployment

See **[DEPLOYMENT.md](DEPLOYMENT.md)**. Short version:

- **Render (free)**: the repo has a `render.yaml` Blueprint (one Docker service, web and engine together).
  Models are exported to ONNX and run on ONNX Runtime (no PyTorch at serve time), so the whole app
  peaks at about 410 MB of RAM and fits the 512 MB free tier.
- **Any VPS / local**: root `Dockerfile`, or `docker-compose.yml` for two containers.
- Hugging Face Spaces also works with the root `Dockerfile` (port 7860), but Docker Spaces now need a paid plan.

> Vercel alone is **not** enough: the engine needs a Python server, and the app writes uploads to disk.

### Serving with ONNX Runtime

`python -m forensics_engine.export_onnx weights/forensicnet.pt weights/forensicnet.onnx` converts a
checkpoint. Grad-CAM is built into the exported graph: the fusion head is Linear → ReLU → Linear on
the average-pooled feature map, so the gradient of the logit with respect to each feature channel is
spatially constant and can be computed in closed form. The tests check that ONNX and PyTorch give the
same scores and heatmaps. The engine uses a `.onnx` file when present and falls back to the `.pt`
checkpoint (`FORENSICS_BACKEND=torch` forces PyTorch).

## API

| Method | Path | Description |
|---|---|---|
| `POST` | `/api/analyze` | multipart `file` → runs the engine, stores and returns the analysis |
| `GET` | `/api/analyses` | history (newest first) |
| `GET` | `/api/analyses/:id` | one analysis incl. full engine report |
| `DELETE` | `/api/analyses/:id` | delete an analysis |
| `GET` | `/api/media/:id` | stored copy of the uploaded file |
| `GET` | `/api/stats` | aggregate statistics |
| `GET` | `/api/engine/health` | engine + model status |
| `POST` | engine `:8000/analyze` | raw engine endpoint (same report, no storage) |

Full report schema: [API_DOCUMENTATION.md](API_DOCUMENTATION.md).

## Project structure

```
app/                     Next.js pages + API routes
components/              UI (forensics-report, heatmap-viewer, analysis-logs, ...)
lib/forensics-engine.ts  client for the Python engine
lib/database.ts          JSON store (DATA_DIR)
forensics-engine/
  app.py                 FastAPI service
  forensics_engine/      model.py · spectral.py · preprocess.py · detector.py (ONNX/PyTorch + Grad-CAM)
                         export_onnx.py · faces.py
                         classical.py (ELA, noise, FFT, metadata) · pipeline.py (decision)
  training/              train_forensicnet.py · build_kaggle_notebooks.py · kaggle/*.ipynb
  tests/                 pytest suite
  weights/               trained models: .pt (PyTorch) + .onnx (served)
Dockerfile               single-container deployment (Render free tier)
render.yaml              Render Blueprint
docker-compose.yml       two-container deployment
```

## Tests

```bash
cd forensics-engine && pip install -r requirements-train.txt && python -m pytest -q   # engine: preprocessing, forensics, pipeline, API
npx tsc --noEmit && npm run build               # web app type-check + production build
```

## Limitations

- Detectors generalise imperfectly to generators that were not in the training data; expect lower
  accuracy on brand-new models than on the held-out test set.
- Old, scanned or very small real photos can be flagged as AI-generated (see Results), because the
  training set's real images are all high-resolution modern photos.
- Heavy compression, resizing, screenshots and social-media re-encoding weaken forensic traces.
- FaceNet-DF is trained on fully synthetic StyleGAN faces; face-swap video deepfakes are only partly covered.
- A verdict is evidence for human review, not proof.

## References

- Tan & Le, *EfficientNet*, ICML 2019
- Wang et al., *CNN-generated images are surprisingly easy to spot… for now*, CVPR 2020
- Durall et al., *Watch your Up-Convolution: CNN Based Generative Deep Neural Networks are Failing to Reproduce Spectral Distributions*, CVPR 2020
- Selvaraju et al., *Grad-CAM*, ICCV 2017
- Guo et al., *On Calibration of Modern Neural Networks*, ICML 2017
- Lukáš, Fridrich & Goljan, *Digital camera identification from sensor pattern noise* (PRNU), IEEE TIFS 2006

## Author

Sneh Brahmbhatt — B.Tech IT, MBIT Anand · [github.com/Sneh9110](https://github.com/Sneh9110)
