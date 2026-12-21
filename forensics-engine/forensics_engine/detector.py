"""
Deep learning inference + Grad-CAM for ForensicNet.

Two interchangeable backends:
  * ONNX Runtime (default when a .onnx file is present): no PyTorch at serve time,
    ~5x less memory, so the engine fits small free hosting tiers. Grad-CAM is part
    of the exported graph (see export_onnx.py).
  * PyTorch (.pt checkpoint): used when no .onnx exists, or FORENSICS_BACKEND=torch.
"""
from __future__ import annotations

import json
import logging
import os

import cv2
import numpy as np
from PIL import Image

from .preprocess import crop_to_arrays, normalize_size, tile_positions

log = logging.getLogger("forensics.detector")
WEIGHTS_DIR = os.path.join(os.path.dirname(__file__), "..", "weights")


class _Cfg:
    def __init__(self, crop_size: int = 224, spectrum_bins: int = 128, **_):
        self.crop_size, self.spectrum_bins = crop_size, spectrum_bins


class OnnxBackend:
    name = "onnxruntime"

    def __init__(self, path: str):
        import onnxruntime as ort

        so = ort.SessionOptions()
        so.intra_op_num_threads = int(os.environ.get("ORT_THREADS", "2"))
        so.inter_op_num_threads = 1
        so.enable_cpu_mem_arena = False      # give memory back between requests
        so.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
        self.sess = ort.InferenceSession(path, so, providers=["CPUExecutionProvider"])
        meta = self.sess.get_modelmeta().custom_metadata_map
        self.cfg = _Cfg(**json.loads(meta.get("config", "{}")))
        self.temperature = float(meta.get("temperature", 1.0))
        self.metrics = json.loads(meta.get("metrics", "{}"))
        self.device = "cpu"

    def run(self, xb: np.ndarray, sb: np.ndarray, with_cam: bool):
        # one tile at a time keeps peak memory low on small instances
        logits, cams = [], []
        for i in range(len(xb)):
            lo, cam = self.sess.run(None, {"image": xb[i:i + 1], "spectrum": sb[i:i + 1]})
            logits.append(lo[0])
            cams.append(cam[0])
        return np.asarray(logits, np.float32), (np.stack(cams) if with_cam else None)


class TorchBackend:
    name = "pytorch"

    def __init__(self, path: str, device: str | None = None):
        import torch

        from .model import load_checkpoint

        self.torch = torch
        self.device = device or ("cuda" if torch.cuda.is_available() else "cpu")
        self.model, self.temperature, self.metrics = load_checkpoint(path, self.device)
        self.cfg = self.model.cfg
        self.acts = self.grads = None
        target = self.model.features[-1]
        target.register_forward_hook(lambda _m, _i, out: setattr(self, "acts", out))
        target.register_full_backward_hook(lambda _m, _gi, go: setattr(self, "grads", go[0]))

    def run(self, xb: np.ndarray, sb: np.ndarray, with_cam: bool):
        """Grad-CAM (Selvaraju et al., 2017) on the last EfficientNet feature block."""
        torch = self.torch
        x = torch.from_numpy(xb).to(self.device)
        s = torch.from_numpy(sb).to(self.device)
        if not with_cam:
            with torch.no_grad():
                return self.model(x, s).cpu().numpy(), None
        self.model.zero_grad(set_to_none=True)
        logits = self.model(x, s)
        logits.sum().backward()  # gradient w.r.t. the "synthetic" logit
        w = self.grads.mean(dim=(2, 3), keepdim=True)
        cam = torch.relu((w * self.acts).sum(dim=1))  # B x h x w
        return logits.detach().cpu().numpy(), cam.detach().cpu().numpy()


def _onnx_available() -> bool:
    try:
        import onnxruntime  # noqa: F401
        return True
    except ImportError:
        return False


class Detector:
    def __init__(self, weights_path: str | None = None, device: str | None = None,
                 env_var: str = "FORENSICNET_WEIGHTS", filename: str = "forensicnet.pt",
                 description: str = "EfficientNet-B0 RGB branch + FFT radial-spectrum branch (ForensicNet)"):
        self.description = description
        self.url_env = env_var.replace("_WEIGHTS", "_URL")
        self.weights_path = weights_path or os.environ.get(env_var) or self._default_path(filename)
        self.device_pref = device
        self.backend = None
        self.temperature = 1.0
        self.metrics: dict = {}
        self.error: str | None = None
        self._load()

    @staticmethod
    def _default_path(filename: str) -> str:
        """Prefer the ONNX export next to the .pt checkpoint unless told otherwise."""
        pt = os.path.join(WEIGHTS_DIR, filename)
        onnx_path = os.path.splitext(pt)[0] + ".onnx"
        want_torch = os.environ.get("FORENSICS_BACKEND", "").lower() == "torch"
        if not want_torch and os.path.exists(onnx_path) and _onnx_available():
            return onnx_path
        return pt

    def _download(self, url: str) -> None:
        import urllib.request

        os.makedirs(os.path.dirname(os.path.abspath(self.weights_path)), exist_ok=True)
        tmp = self.weights_path + ".part"
        log.info("Downloading weights %s -> %s", url, self.weights_path)
        urllib.request.urlretrieve(url, tmp)
        os.replace(tmp, self.weights_path)

    def _load(self) -> None:
        url = os.environ.get(self.url_env) if self.url_env else None
        if not os.path.exists(self.weights_path) and url:
            try:
                self._download(url)
            except Exception as e:
                log.warning("Weight download failed: %s", e)
        if not os.path.exists(self.weights_path):
            self.error = f"No trained weights at {os.path.abspath(self.weights_path)}"
            log.warning(self.error)
            return
        try:
            if self.weights_path.endswith(".onnx"):
                self.backend = OnnxBackend(self.weights_path)
            else:
                self.backend = TorchBackend(self.weights_path, self.device_pref)
            self.temperature, self.metrics = self.backend.temperature, self.backend.metrics
            log.info("Loaded %s via %s (T=%.3f)", self.weights_path, self.backend.name, self.temperature)
        except Exception as e:  # corrupted / incompatible checkpoint, missing runtime
            self.error = f"Failed to load weights: {e}"
            log.exception(self.error)

    @property
    def available(self) -> bool:
        return self.backend is not None

    def info(self) -> dict:
        return {
            "available": self.available,
            "architecture": self.description,
            "weights": os.path.basename(self.weights_path),
            "temperature": self.temperature,
            "training_metrics": self.metrics,
            "device": self.backend.device if self.backend else "cpu",
            "runtime": self.backend.name if self.backend else None,
            "error": self.error,
        }

    def predict(self, img: Image.Image, with_cam: bool = True) -> dict:
        """Tile the image, average P(synthetic) across tiles and stitch Grad-CAM."""
        if not self.available:
            raise RuntimeError(self.error or "model unavailable")

        img = normalize_size(img.convert("RGB"))
        rgb = np.asarray(img)
        h, w = rgb.shape[:2]
        cfg = self.backend.cfg
        cs = cfg.crop_size
        positions = tile_positions(h, w, cs)

        imgs, specs = [], []
        for y, x in positions:
            t, s = crop_to_arrays(rgb[y:y + cs, x:x + cs], cfg.spectrum_bins)
            imgs.append(t)
            specs.append(s)
        logits, cams = self.backend.run(np.stack(imgs), np.stack(specs), with_cam)

        probs = 1.0 / (1.0 + np.exp(-logits / self.temperature))
        result = {
            "synthetic_probability": float(probs.mean()),
            "tile_probabilities": [round(float(p), 4) for p in probs],
            "tiles": len(positions),
        }

        if cams is not None:
            canvas = np.zeros((h, w), np.float32)
            cover = np.zeros((h, w), np.float32)
            # Hann-window blending: tile centres count more than tile borders
            win = np.outer(np.hanning(cs), np.hanning(cs)).astype(np.float32) + 1e-3
            for (y, x), cam in zip(positions, cams):
                up = cv2.resize(cam.astype(np.float32), (cs, cs), interpolation=cv2.INTER_CUBIC)
                canvas[y:y + cs, x:x + cs] += up * win
                cover[y:y + cs, x:x + cs] += win
            canvas = np.where(cover > 0, canvas / np.maximum(cover, 1e-6), 0)
            grid = cv2.resize(canvas, (32, 32), interpolation=cv2.INTER_AREA)
            grid = (grid - grid.min()) / (grid.max() - grid.min() + 1e-8)
            result["gradcam"] = grid.round(3).tolist()
        return result
