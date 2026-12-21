"""
Forensics Engine - FastAPI service.

Run:  uvicorn app:app --host 0.0.0.0 --port 8000
"""
from __future__ import annotations

import ctypes
import gc
import hashlib
import logging
import os

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from forensics_engine.pipeline import ENGINE_VERSION, ForensicsPipeline

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

MAX_BYTES = int(os.environ.get("MAX_UPLOAD_MB", "100")) * 1024 * 1024
IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp", "image/bmp", "image/tiff"}
VIDEO_TYPES = {"video/mp4": ".mp4", "video/quicktime": ".mov", "video/x-msvideo": ".avi", "video/webm": ".webm"}

app = FastAPI(title="AI Media Forensics Engine", version=ENGINE_VERSION)
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get("CORS_ORIGINS", "http://localhost:3000").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)
pipeline = ForensicsPipeline()

try:  # glibc keeps freed memory by default; hand it back to the OS after each analysis
    _malloc_trim = ctypes.CDLL("libc.so.6").malloc_trim
except (OSError, AttributeError):
    _malloc_trim = None


def _release_memory() -> None:
    gc.collect()
    if _malloc_trim:
        _malloc_trim(0)


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "engine_version": ENGINE_VERSION, "models": pipeline.models_info()}


@app.post("/analyze")
async def analyze(file: UploadFile = File(...)) -> dict:
    raw = await file.read()
    if not raw:
        raise HTTPException(400, "Empty file")
    if len(raw) > MAX_BYTES:
        raise HTTPException(413, f"File larger than {MAX_BYTES // (1024 * 1024)} MB")

    ctype = (file.content_type or "").lower()
    try:
        if ctype in IMAGE_TYPES or ctype.startswith("image/"):
            result = pipeline.analyze_image(raw)
        elif ctype in VIDEO_TYPES or ctype.startswith("video/"):
            result = pipeline.analyze_video(raw, VIDEO_TYPES.get(ctype, ".mp4"))
        else:
            raise HTTPException(415, f"Unsupported media type: {ctype or 'unknown'}")
    except HTTPException:
        raise
    except Exception as e:
        logging.exception("analysis failed")
        raise HTTPException(422, f"Could not analyse file: {e}") from e
    finally:
        _release_memory()

    result["file"] = {
        "name": file.filename,
        "content_type": ctype,
        "size": len(raw),
        "md5": hashlib.md5(raw).hexdigest(),
        "sha256": hashlib.sha256(raw).hexdigest(),
    }
    return result
