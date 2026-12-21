# Testing Guide

## 1. Engine unit tests

```bash
cd forensics-engine
pip install -r requirements-train.txt   # tests also need PyTorch + onnx
python -m pytest -q
```

Covers: FFT radial spectrum, checkerboard-artefact peak detection, tiling, resizing bounds,
Stable Diffusion metadata detection, JPEG quality estimation, the full pipeline with and without a
model (Grad-CAM grid shape and range), ONNX export parity with PyTorch, large-JPEG decoding and the FastAPI endpoints. The tests use a randomly initialised
network, so they check mechanics, not accuracy.

## 2. Web app

```bash
npx tsc --noEmit      # type-check
npm run build         # production build (type errors fail the build)
```

## 3. End-to-end smoke test

```bash
# terminal 1
cd forensics-engine && uvicorn app:app --port 8000
# terminal 2
npm run build && npm start
# terminal 3
curl -s localhost:3000/api/engine/health
curl -s -F "file=@some-photo.jpg" localhost:3000/api/analyze | head -c 400
```
Then open the returned `/analysis/<id>` page and its heatmap.

## 4. Model accuracy

Accuracy is measured only by the training run on held-out data (`*_metrics.json`): test split,
test re-compressed at JPEG-75 and test downscaled 50 %. To evaluate a checkpoint on your own labelled folder (any layout with `real/` and `fake/` folders):

```bash
cd forensics-engine
python training/evaluate.py --weights weights/forensicnet.pt --data /path/to/eval_set
python training/evaluate.py --weights weights/forensicnet.pt --data /path/to/eval_set --perturb jpeg75
```

## 5. Manual checks worth doing

| Input | Expected |
|---|---|
| Photo straight from a phone camera (EXIF intact) | camera make/model shown; usually `real` |
| PNG from Automatic1111 / ComfyUI with the prompt chunk | `synthetic` via metadata signature |
| Midjourney / DALL·E image re-saved as JPEG | ForensicNet should flag it; check Grad-CAM |
| thispersondoesnotexist.com face | FaceNet-DF should flag the face |
| Heavily compressed WhatsApp image | lower confidence, possibly `uncertain` |
