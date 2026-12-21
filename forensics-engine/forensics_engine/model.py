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

from .spectral import IMAGENET_MEAN, IMAGENET_STD, radial_spectrum, rgb_to_gray  # noqa: F401  (re-exported)


@dataclass
class ModelConfig:
    crop_size: int = 224
    spectrum_bins: int = 128
    freq_dim: int = 128
    dropout: float = 0.3

    def to_dict(self) -> dict:
        return asdict(self)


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
