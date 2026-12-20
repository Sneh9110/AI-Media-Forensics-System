"""Image preprocessing shared by training and inference."""
from __future__ import annotations

import numpy as np
import torch
from PIL import Image

from .model import IMAGENET_MEAN, IMAGENET_STD, radial_spectrum, rgb_to_gray

MIN_SIDE = 256
MAX_SIDE = 1024


def normalize_size(img: Image.Image) -> Image.Image:
    """
    Keep native resolution where possible: resizing smooths away the very
    high-frequency artifacts the detector relies on. Only upscale tiny images
    and downscale very large ones.
    """
    w, h = img.size
    short = min(w, h)
    if short < MIN_SIDE:
        s = MIN_SIDE / short
        img = img.resize((round(w * s), round(h * s)), Image.BICUBIC)
    elif short > MAX_SIDE:
        s = MAX_SIDE / short
        img = img.resize((round(w * s), round(h * s)), Image.LANCZOS)
    return img


def crop_to_inputs(crop_rgb: np.ndarray, bins: int) -> tuple[torch.Tensor, torch.Tensor]:
    """HxWx3 uint8 crop -> (normalised CHW image tensor, spectrum tensor)."""
    x = torch.from_numpy(crop_rgb.astype(np.float32) / 255.0).permute(2, 0, 1)
    mean = torch.tensor(IMAGENET_MEAN).view(3, 1, 1)
    std = torch.tensor(IMAGENET_STD).view(3, 1, 1)
    x = (x - mean) / std
    spec = torch.from_numpy(radial_spectrum(rgb_to_gray(crop_rgb), bins))
    return x, spec


def tile_positions(h: int, w: int, crop: int, max_per_axis: int = 3) -> list[tuple[int, int]]:
    """Evenly spaced crop origins covering the image (up to 3x3 tiles)."""
    def axis(n: int) -> list[int]:
        if n <= crop:
            return [0]
        k = min(max_per_axis, int(np.ceil(n / crop)))
        return [round(i * (n - crop) / (k - 1)) for i in range(k)] if k > 1 else [(n - crop) // 2]
    return [(y, x) for y in axis(h) for x in axis(w)]
