"""Numpy-only helpers shared by training and inference (no PyTorch import)."""
from __future__ import annotations

import numpy as np

IMAGENET_MEAN = (0.485, 0.456, 0.406)
IMAGENET_STD = (0.229, 0.224, 0.225)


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
