"""Image preprocessing shared by training and inference."""
from __future__ import annotations

import numpy as np
from PIL import Image

from .spectral import IMAGENET_MEAN, IMAGENET_STD, radial_spectrum, rgb_to_gray

_MEAN = np.array(IMAGENET_MEAN, np.float32).reshape(3, 1, 1)
_STD = np.array(IMAGENET_STD, np.float32).reshape(3, 1, 1)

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


def crop_to_arrays(crop_rgb: np.ndarray, bins: int) -> tuple[np.ndarray, np.ndarray]:
    """HxWx3 uint8 crop -> (normalised CHW float32 image, float32 spectrum). No PyTorch needed."""
    x = (crop_rgb.astype(np.float32) / 255.0).transpose(2, 0, 1)
    x = (x - _MEAN) / _STD
    return np.ascontiguousarray(x, np.float32), radial_spectrum(rgb_to_gray(crop_rgb), bins)


def crop_to_inputs(crop_rgb: np.ndarray, bins: int):
    """Same as crop_to_arrays but returns torch tensors (training / PyTorch backend)."""
    import torch

    x, spec = crop_to_arrays(crop_rgb, bins)
    return torch.from_numpy(x), torch.from_numpy(spec)


def tile_positions(h: int, w: int, crop: int, max_per_axis: int = 3) -> list[tuple[int, int]]:
    """Evenly spaced crop origins covering the image (up to 3x3 tiles)."""
    def axis(n: int) -> list[int]:
        if n <= crop:
            return [0]
        k = min(max_per_axis, int(np.ceil(n / crop)))
        return [round(i * (n - crop) / (k - 1)) for i in range(k)] if k > 1 else [(n - crop) // 2]
    return [(y, x) for y in axis(h) for x in axis(w)]
