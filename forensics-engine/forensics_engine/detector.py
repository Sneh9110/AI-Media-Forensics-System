"""Deep learning inference + Grad-CAM for ForensicNet."""
from __future__ import annotations

import logging
import os

import cv2
import numpy as np
import torch
from PIL import Image

from .model import load_checkpoint
from .preprocess import crop_to_inputs, normalize_size, tile_positions

log = logging.getLogger("forensics.detector")


class GradCAM:
    """Grad-CAM (Selvaraju et al., 2017) on the last EfficientNet feature block."""

    def __init__(self, model: torch.nn.Module):
        self.model = model
        self.acts = None
        self.grads = None
        target = model.features[-1]
        target.register_forward_hook(self._save_acts)
        target.register_full_backward_hook(self._save_grads)

    def _save_acts(self, _m, _i, out):
        self.acts = out

    def _save_grads(self, _m, _gi, go):
        self.grads = go[0]

    def __call__(self, image: torch.Tensor, spectrum: torch.Tensor) -> tuple[torch.Tensor, np.ndarray]:
        self.model.zero_grad(set_to_none=True)
        logits = self.model(image, spectrum)
        logits.sum().backward()  # gradient w.r.t. the "synthetic" logit
        w = self.grads.mean(dim=(2, 3), keepdim=True)
        cam = torch.relu((w * self.acts).sum(dim=1))  # B x h x w
        # raw (un-normalised) maps: tiles are blended and min-max scaled together later,
        # so neighbouring tiles stay comparable and no seams appear
        return logits.detach(), cam.detach().cpu().numpy()


class Detector:
    def __init__(self, weights_path: str | None = None, device: str | None = None,
                 env_var: str = "FORENSICNET_WEIGHTS", filename: str = "forensicnet.pt",
                 description: str = "EfficientNet-B0 RGB branch + FFT radial-spectrum branch (ForensicNet)"):
        self.description = description
        self.url_env = env_var.replace("_WEIGHTS", "_URL")
        self.weights_path = weights_path or os.environ.get(
            env_var, os.path.join(os.path.dirname(__file__), "..", "weights", filename)
        )
        self.device = device or ("cuda" if torch.cuda.is_available() else "cpu")
        self.model = None
        self.temperature = 1.0
        self.metrics: dict = {}
        self.error: str | None = None
        self._load()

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
            self.model, self.temperature, self.metrics = load_checkpoint(self.weights_path, self.device)
            self.gradcam = GradCAM(self.model)
            log.info("Loaded ForensicNet (T=%.3f) from %s", self.temperature, self.weights_path)
        except Exception as e:  # corrupted / incompatible checkpoint
            self.error = f"Failed to load weights: {e}"
            log.exception(self.error)

    @property
    def available(self) -> bool:
        return self.model is not None

    def info(self) -> dict:
        return {
            "available": self.available,
            "architecture": self.description,
            "weights": os.path.basename(self.weights_path),
            "temperature": self.temperature,
            "training_metrics": self.metrics,
            "device": self.device,
            "error": self.error,
        }

    def predict(self, img: Image.Image, with_cam: bool = True) -> dict:
        """Tile the image, average P(synthetic) across tiles and stitch Grad-CAM."""
        if not self.available:
            raise RuntimeError(self.error or "model unavailable")

        img = normalize_size(img.convert("RGB"))
        rgb = np.asarray(img)
        h, w = rgb.shape[:2]
        cs = self.model.cfg.crop_size
        positions = tile_positions(h, w, cs)

        imgs, specs = [], []
        for y, x in positions:
            t, s = crop_to_inputs(rgb[y:y + cs, x:x + cs], self.model.cfg.spectrum_bins)
            imgs.append(t)
            specs.append(s)
        xb = torch.stack(imgs).to(self.device)
        sb = torch.stack(specs).to(self.device)

        if with_cam:
            logits, cams = self.gradcam(xb, sb)
        else:
            with torch.no_grad():
                logits = self.model(xb, sb)
            cams = None

        probs = torch.sigmoid(logits / self.temperature).cpu().numpy()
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
