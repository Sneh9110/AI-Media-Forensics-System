"""
Engine tests. Run:  cd forensics-engine && python -m pytest -q
They use a randomly initialised model (no download, no trained weights needed),
so they check the pipeline mechanics, not detection accuracy.
"""
import io
import os
import sys
from pathlib import Path

import numpy as np
import pytest
import torch
from PIL import Image, PngImagePlugin

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from forensics_engine import classical  # noqa: E402
from forensics_engine.model import ForensicNet, ModelConfig, radial_spectrum, save_checkpoint  # noqa: E402
from forensics_engine.preprocess import normalize_size, tile_positions  # noqa: E402


def _jpeg(img: Image.Image, q: int = 90) -> bytes:
    b = io.BytesIO()
    img.save(b, "JPEG", quality=q)
    return b.getvalue()


@pytest.fixture(scope="module")
def photo() -> Image.Image:
    rng = np.random.default_rng(0)
    base = np.linspace(0, 255, 400 * 300 * 3).reshape(300, 400, 3)
    return Image.fromarray(np.clip(base + rng.normal(0, 8, base.shape), 0, 255).astype(np.uint8))


@pytest.fixture(scope="module")
def weights(tmp_path_factory) -> str:
    torch.manual_seed(0)
    path = tmp_path_factory.mktemp("w") / "rand.pt"
    save_checkpoint(str(path), ForensicNet(ModelConfig(), pretrained_backbone=False), 1.0, {"dataset": "test"})
    return str(path)


def test_radial_spectrum_shape_and_norm():
    prof = radial_spectrum(np.random.rand(224, 224).astype(np.float32), 128)
    assert prof.shape == (128,)
    assert abs(prof.mean()) < 1e-4 and abs(prof.std() - 1) < 1e-2


def test_checkerboard_artifact_gives_spectral_peaks():
    import cv2
    rng = np.random.default_rng(1)
    natural = cv2.GaussianBlur(rng.normal(128, 40, (512, 512)).astype(np.float32), (0, 0), 1.5)
    yy, xx = np.indices(natural.shape)
    checker = natural + 4 * ((xx % 4 < 2) ^ (yy % 4 < 2))  # transposed-conv style artefact
    rgb = lambda g: np.stack([g] * 3, -1).clip(0, 255).astype(np.uint8)  # noqa: E731
    assert classical.frequency_analysis(rgb(natural))["spectral_peak_count"] == 0
    f = classical.frequency_analysis(rgb(checker))
    assert f["spectral_peak_count"] >= 2 and f["periodic_artifact_flag"]


def test_tiles_cover_image():
    pos = tile_positions(600, 900, 224)
    assert len(pos) == 9
    assert max(y for y, _ in pos) + 224 == 600 and max(x for _, x in pos) + 224 == 900


def test_normalize_size_bounds():
    assert min(normalize_size(Image.new("RGB", (100, 80))).size) == 256
    assert min(normalize_size(Image.new("RGB", (4000, 3000))).size) == 1024


def test_metadata_detects_sd_parameters(photo):
    meta = PngImagePlugin.PngInfo()
    meta.add_text("parameters", "a photo of a cat, Steps: 30, Sampler: DPM++, Model: sdxl")
    buf = io.BytesIO()
    photo.save(buf, "PNG", pnginfo=meta)
    img = Image.open(io.BytesIO(buf.getvalue()))
    out = classical.metadata_analysis(img, buf.getvalue())
    assert out["ai_signatures"]


def test_jpeg_quality_estimate(photo):
    img = Image.open(io.BytesIO(_jpeg(photo, 75)))
    q = classical.estimate_jpeg_quality(img)
    assert q is not None and 70 <= q <= 80


def test_pipeline_without_model(photo, monkeypatch):
    monkeypatch.setenv("FORENSICNET_WEIGHTS", "/nonexistent.pt")
    monkeypatch.setenv("FACENET_WEIGHTS", "/nonexistent.pt")
    from forensics_engine.pipeline import ForensicsPipeline

    r = ForensicsPipeline().analyze_image(_jpeg(photo))
    assert r["prediction"] == "uncertain"
    assert r["synthetic_probability"] is None
    assert r["heatmap"]["source"] == "ela"
    assert r["metadata"]["width"] == 400


def test_pipeline_with_model_and_gradcam(photo, weights, monkeypatch):
    monkeypatch.setenv("FORENSICNET_WEIGHTS", weights)
    monkeypatch.setenv("FACENET_WEIGHTS", weights)
    from forensics_engine.pipeline import ForensicsPipeline

    r = ForensicsPipeline().analyze_image(_jpeg(photo))
    assert 0.0 <= r["synthetic_probability"] <= 1.0
    assert r["prediction"] in {"real", "synthetic", "uncertain"}
    grid = np.array(r["heatmap"]["grid"])
    assert r["heatmap"]["source"] == "gradcam" and grid.shape == (32, 32)
    assert grid.min() >= 0 and grid.max() <= 1


def test_api_endpoints(photo, weights, monkeypatch):
    monkeypatch.setenv("FORENSICNET_WEIGHTS", weights)
    from fastapi.testclient import TestClient

    import importlib
    import app as app_module
    importlib.reload(app_module)
    c = TestClient(app_module.app)
    assert c.get("/health").json()["status"] == "ok"
    res = c.post("/analyze", files={"file": ("p.jpg", _jpeg(photo), "image/jpeg")})
    assert res.status_code == 200 and res.json()["file"]["sha256"]
    assert c.post("/analyze", files={"file": ("x.txt", b"hello", "text/plain")}).status_code == 415


def test_onnx_export_matches_pytorch(photo, weights, tmp_path):
    """The ONNX graph (used in production) must give the same scores and Grad-CAM as PyTorch."""
    pytest.importorskip("onnxruntime")
    pytest.importorskip("onnx")
    from forensics_engine.detector import Detector
    from forensics_engine.export_onnx import export

    onnx_path = str(tmp_path / "rand.onnx")
    export(weights, onnx_path)
    a, b = Detector(weights_path=onnx_path), Detector(weights_path=weights)
    assert a.info()["runtime"] == "onnxruntime" and b.info()["runtime"] == "pytorch"
    ra, rb = a.predict(photo), b.predict(photo)
    assert ra["tile_probabilities"] == pytest.approx(rb["tile_probabilities"], abs=1e-4)
    assert np.abs(np.array(ra["gradcam"]) - np.array(rb["gradcam"])).max() < 0.01


def test_large_jpeg_reports_original_size(weights, monkeypatch):
    monkeypatch.setenv("FORENSICNET_WEIGHTS", weights)
    monkeypatch.setenv("FACENET_WEIGHTS", "/nonexistent.pt")
    from forensics_engine.pipeline import ForensicsPipeline

    rng = np.random.default_rng(2)
    big = Image.fromarray((rng.random((2400, 3200, 3)) * 255).astype(np.uint8))
    r = ForensicsPipeline().analyze_image(_jpeg(big))
    assert (r["metadata"]["width"], r["metadata"]["height"]) == (3200, 2400)
    assert 0.0 <= r["synthetic_probability"] <= 1.0
