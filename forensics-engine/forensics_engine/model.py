"""
ForensicNet: two-branch deep learning detector for AI-generated images.

  RGB branch       : EfficientNet-B0 (ImageNet-pretrained, fine-tuned on real/fake data)
  Frequency branch : MLP over the azimuthally-averaged log-FFT spectrum of the image
  Fusion head      : concatenated features -> MLP -> single logit (P(synthetic))

The same module is imported by the training script and the inference server,
so preprocessing is guaranteed to be identical in both places.
"""
from __future__ import annotations

from dataclasses import dataclass, asdict

import numpy as np
import torch
import torch.nn as nn
from torchvision import models

IMAGENET_MEAN = (0.485, 0.456, 0.406)
IMAGENET_STD = (0.229, 0.224, 0.225)


@dataclass
class ModelConfig:
    crop_size: int = 224
    spectrum_bins: int = 128
    freq_dim: int = 128
    dropout: float = 0.3

    def to_dict(self) -> dict:
        return asdict(self)


# --------------------------------------------------------------------------- #
# Frequency features (shared by training + inference)
# --------------------------------------------------------------------------- #
def radial_spectrum(gray: np.ndarray, bins: int = 128) -> np.ndarray:
    """
    Azimuthally averaged log-magnitude spectrum of a grayscale image.

    GAN / diffusion up-sampling layers leave periodic artifacts that show up as
    bumps in the high-frequency end of this 1-D curve (Durall et al., CVPR 2020).
    Returns a z-normalised float32 vector of length `bins`.
    """
    g = gray.astype(np.float32)
    g = g - g.mean()
    # Hann window reduces edge leakage that would otherwise dominate the spectrum
    h, w = g.shape
    win = np.outer(np.hanning(h), np.hanning(w)).astype(np.float32)
    f = np.fft.fftshift(np.fft.fft2(g * win))
    mag = np.log1p(np.abs(f))

    cy, cx = h // 2, w // 2
    y, x = np.indices((h, w))
    r = np.sqrt((x - cx) ** 2 + (y - cy) ** 2)
    r_norm = r / r.max()
    idx = np.minimum((r_norm * bins).astype(np.int64), bins - 1)

    sums = np.bincount(idx.ravel(), weights=mag.ravel(), minlength=bins)
    counts = np.bincount(idx.ravel(), minlength=bins)
    prof = sums / np.maximum(counts, 1)
    prof = (prof - prof.mean()) / (prof.std() + 1e-6)
    return prof.astype(np.float32)


def rgb_to_gray(rgb: np.ndarray) -> np.ndarray:
    """uint8/float HxWx3 RGB -> float32 HxW luminance."""
    rgb = rgb.astype(np.float32)
    return 0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]


# --------------------------------------------------------------------------- #
# Network
# --------------------------------------------------------------------------- #
class ForensicNet(nn.Module):
    def __init__(self, cfg: ModelConfig | None = None, pretrained_backbone: bool = True):
        super().__init__()
        self.cfg = cfg or ModelConfig()

        weights = models.EfficientNet_B0_Weights.IMAGENET1K_V1 if pretrained_backbone else None
        effnet = models.efficientnet_b0(weights=weights)
        self.features = effnet.features          # last block is the Grad-CAM target
        self.pool = nn.AdaptiveAvgPool2d(1)
        rgb_dim = 1280

        self.freq_branch = nn.Sequential(
            nn.Linear(self.cfg.spectrum_bins, 256),
            nn.ReLU(inplace=True),
            nn.Dropout(0.2),
            nn.Linear(256, self.cfg.freq_dim),
            nn.ReLU(inplace=True),
        )

        self.head = nn.Sequential(
            nn.Dropout(self.cfg.dropout),
            nn.Linear(rgb_dim + self.cfg.freq_dim, 256),
            nn.ReLU(inplace=True),
            nn.Dropout(self.cfg.dropout),
            nn.Linear(256, 1),
        )

    def forward(self, image: torch.Tensor, spectrum: torch.Tensor) -> torch.Tensor:
        fmap = self.features(image)
        rgb = torch.flatten(self.pool(fmap), 1)
        freq = self.freq_branch(spectrum)
        return self.head(torch.cat([rgb, freq], dim=1)).squeeze(1)  # logit


def save_checkpoint(path: str, model: ForensicNet, temperature: float, metrics: dict) -> None:
    torch.save(
        {
            "state_dict": model.state_dict(),
            "config": model.cfg.to_dict(),
            "temperature": float(temperature),
            "metrics": metrics,
            "arch": "ForensicNet-EfficientNetB0-FFT",
        },
        path,
    )


def load_checkpoint(path: str, device: str = "cpu") -> tuple[ForensicNet, float, dict]:
    ckpt = torch.load(path, map_location=device, weights_only=False)
    model = ForensicNet(ModelConfig(**ckpt["config"]), pretrained_backbone=False)
    model.load_state_dict(ckpt["state_dict"])
    model.eval().to(device)
    return model, float(ckpt.get("temperature", 1.0)), ckpt.get("metrics", {})
