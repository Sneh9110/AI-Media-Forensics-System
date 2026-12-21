"""
Classical (non-learned) image forensics. Deterministic: the same file always
gives the same numbers. These are supporting evidence, reported alongside the
deep learning verdict, never a replacement for it.

  * metadata_analysis  - EXIF camera info, editing software, AI-generator tags
  * ela_analysis       - Error Level Analysis (re-compression differences)
  * noise_analysis     - sensor-noise residual and its spatial consistency
  * frequency_analysis - FFT spectrum statistics and spectral peaks
"""
from __future__ import annotations

import io
import re

import cv2
import numpy as np
from PIL import ExifTags, Image

from .spectral import radial_spectrum, rgb_to_gray

AI_SIGNATURES = re.compile(
    r"(stable[\s_-]?diffusion|midjourney|dall[\s·-]?e|firefly|imagen|novelai|comfyui|"
    r"automatic1111|invokeai|leonardo\.ai|flux|sdxl|ideogram|gpt-?4o|openai|c2pa.*(ai|generat))",
    re.IGNORECASE,
)
EDITOR_SIGNATURES = re.compile(
    r"(photoshop|gimp|lightroom|affinity|pixelmator|snapseed|picsart|canva|facetune|paint\.net)",
    re.IGNORECASE,
)


def _clip01(x: float) -> float:
    return float(max(0.0, min(1.0, x)))


# --------------------------------------------------------------------------- #
# Metadata
# --------------------------------------------------------------------------- #
def metadata_analysis(img: Image.Image, raw: bytes) -> dict:
    exif = {}
    try:
        for k, v in (img.getexif() or {}).items():
            name = ExifTags.TAGS.get(k, str(k))
            if isinstance(v, bytes):
                v = v[:64].decode("latin-1", "ignore")
            exif[name] = str(v)[:200]
    except Exception:
        pass

    # PNG text chunks (Automatic1111 / ComfyUI write prompts into "parameters"/"prompt")
    text_chunks = {k: str(v)[:500] for k, v in (img.info or {}).items() if isinstance(v, (str, bytes))}
    blob = " ".join(list(exif.values()) + list(text_chunks.values()) + list(text_chunks.keys()))
    # also scan raw XMP/C2PA region for generator names
    head = raw[:200_000].decode("latin-1", "ignore")

    ai_hits = sorted({m.group(0).lower() for m in AI_SIGNATURES.finditer(blob + " " + head)})
    editor_hits = sorted({m.group(0).lower() for m in EDITOR_SIGNATURES.finditer(blob + " " + head)})
    has_sd_params = any(k.lower() in ("parameters", "prompt", "workflow") for k in text_chunks)

    camera = {k: exif[k] for k in ("Make", "Model", "DateTime", "Software") if k in exif}
    quality = estimate_jpeg_quality(img)

    findings = []
    if ai_hits or has_sd_params:
        findings.append(f"Generator signature in the metadata: {', '.join(ai_hits) or 'generation parameters'}.")
    if editor_hits:
        findings.append(f"Editing software recorded in the metadata: {', '.join(editor_hits)}.")
    if "Make" in exif or "Model" in exif:
        findings.append(f"Camera recorded in EXIF: {exif.get('Make', '')} {exif.get('Model', '')}".strip() + ".")
    else:
        findings.append("No camera make or model in the metadata. Common for AI images, but also for screenshots and social-media re-uploads.")

    return {
        "format": img.format,
        "mode": img.mode,
        "width": img.width,
        "height": img.height,
        "exif_present": bool(exif),
        "camera": camera,
        "jpeg_quality_estimate": quality,
        "ai_signatures": ai_hits + (["generation-parameters"] if has_sd_params else []),
        "editor_signatures": editor_hits,
        "findings": findings,
    }


def estimate_jpeg_quality(img: Image.Image) -> int | None:
    """Estimate libjpeg quality from the luminance quantization table."""
    q = getattr(img, "quantization", None)
    if not q or 0 not in q:
        return None
    std_lum = np.array([16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55,
                        14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62,
                        18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92,
                        49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99], np.float32)
    table = np.array(q[0], np.float32)
    scale = float(np.mean(table / std_lum)) * 100.0
    quality = (200.0 - scale) / 2.0 if scale <= 100 else 5000.0 / scale
    return int(round(max(1, min(100, quality))))


# --------------------------------------------------------------------------- #
# Error Level Analysis
# --------------------------------------------------------------------------- #
def ela_analysis(rgb: np.ndarray, quality: int = 90, grid: int = 32) -> dict:
    buf = io.BytesIO()
    Image.fromarray(rgb).save(buf, "JPEG", quality=quality)
    recompressed = np.asarray(Image.open(io.BytesIO(buf.getvalue())).convert("RGB"))
    diff = cv2.absdiff(rgb, recompressed).mean(axis=2, dtype=np.float32)   # uint8 math: 4x less memory

    # block-level map; spliced regions re-compress differently from the rest
    emap = cv2.resize(diff, (grid, grid), interpolation=cv2.INTER_AREA)
    med = float(np.median(emap)) + 1e-6
    outlier_ratio = float(np.mean(emap > 3.0 * med))
    cv = float(emap.std() / (emap.mean() + 1e-6))

    return {
        "mean_error": round(float(diff.mean()), 4),
        "max_block_error": round(float(emap.max()), 4),
        "inconsistency": round(_clip01(cv / 1.5), 4),
        "outlier_block_ratio": round(outlier_ratio, 4),
        "map": (emap / (emap.max() + 1e-6)).round(3).tolist(),
    }


# --------------------------------------------------------------------------- #
# Noise residual (PRNU-style)
# --------------------------------------------------------------------------- #
def noise_analysis(rgb: np.ndarray, block: int = 32) -> dict:
    """
    Camera sensors leave a fine, spatially uniform noise pattern. We extract the
    residual (image - denoised image) and measure (a) its strength and (b) how
    consistent it is across blocks. Very weak residual suggests a synthetic or
    heavily smoothed image; strong local inconsistency suggests splicing.
    """
    gray = rgb_to_gray(rgb)
    den = cv2.fastNlMeansDenoising(gray.clip(0, 255).astype(np.uint8), None, h=5,
                                   templateWindowSize=7, searchWindowSize=21).astype(np.float32)
    resid = gray - den

    h, w = resid.shape
    hb, wb = max(1, h // block), max(1, w // block)
    blocks = resid[: hb * block, : wb * block].reshape(hb, block, wb, block).std(axis=(1, 3))
    local_std = blocks.ravel()
    level = float(np.median(local_std))
    inconsistency = float(local_std.std() / (local_std.mean() + 1e-6))
    kurt = float(((resid - resid.mean()) ** 4).mean() / (resid.var() ** 2 + 1e-9))

    grid_map = cv2.resize(blocks.astype(np.float32), (32, 32), interpolation=cv2.INTER_NEAREST)
    return {
        "residual_level": round(level, 4),
        "inconsistency": round(_clip01(inconsistency / 1.2), 4),
        "kurtosis": round(kurt, 3),
        "low_noise_flag": bool(level < 0.6),
        "map": (grid_map / (grid_map.max() + 1e-6)).round(3).tolist(),
    }


# --------------------------------------------------------------------------- #
# Frequency domain
# --------------------------------------------------------------------------- #
def frequency_analysis(rgb: np.ndarray, size: int = 512) -> dict:
    gray = rgb_to_gray(rgb)
    h, w = gray.shape
    s = min(size, h, w)
    y0, x0 = (h - s) // 2, (w - s) // 2
    crop = gray[y0:y0 + s, x0:x0 + s]

    prof = radial_spectrum(crop, bins=128)
    hi = prof[96:]
    # Spectral peaks: transposed-convolution / up-sampling layers leave periodic
    # "checkerboard" patterns that appear as isolated spikes in the 2-D spectrum.
    # A spike is a local maximum that stands > 2.0 (log-magnitude) above the local
    # median of its neighbourhood; the DC region is ignored.
    win = np.outer(np.hanning(s), np.hanning(s)).astype(np.float32)
    logf = np.log1p(np.abs(np.fft.fftshift(np.fft.fft2((crop - crop.mean()) * win)))).astype(np.float32)
    resid = logf - cv2.medianBlur(logf, 5)
    c = s // 2
    resid[c - 6:c + 7, c - 6:c + 7] = 0
    is_max = resid >= cv2.dilate(resid, np.ones((7, 7), np.uint8))
    peak_count = int((is_max & (resid > 2.0)).sum())

    hf_energy = float(np.mean(prof[64:]) - np.mean(prof[:64]))
    tail_slope = float(np.polyfit(np.arange(hi.size), hi, 1)[0])

    return {
        "radial_spectrum": prof.round(4).tolist(),
        "high_freq_energy": round(hf_energy, 4),
        "high_freq_tail_slope": round(tail_slope, 5),
        "spectral_peak_count": peak_count,
        "periodic_artifact_flag": bool(peak_count >= 2),
    }
