"""
Face localisation + face-specific deepfake classification.

Faces are found with OpenCV's bundled Haar cascade (no download needed), cropped
with a margin and resized to 256x256 - the same framing as the aligned faces in
the "140k Real and Fake Faces" training set - then scored by FaceNet-DF
(a ForensicNet instance fine-tuned on face crops).
"""
from __future__ import annotations

import cv2
import numpy as np
from PIL import Image

from .detector import Detector

FACE_SIZE = 256
MARGIN = 0.30
MAX_FACES = 5

_cascade = None


def _get_cascade():
    global _cascade
    if _cascade is None:
        _cascade = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
    return _cascade


def detect_faces(rgb: np.ndarray, min_size: int = 64) -> list[tuple[int, int, int, int]]:
    """Return up to MAX_FACES boxes (x, y, w, h), largest first."""
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    scale = 1.0
    if max(gray.shape) > 1280:  # speed: detect on a downscaled copy
        scale = 1280 / max(gray.shape)
        gray = cv2.resize(gray, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    boxes = _get_cascade().detectMultiScale(
        cv2.equalizeHist(gray), scaleFactor=1.1, minNeighbors=6,
        minSize=(max(24, int(min_size * scale)),) * 2)
    out = [(int(x / scale), int(y / scale), int(w / scale), int(h / scale)) for x, y, w, h in boxes]
    return sorted(out, key=lambda b: b[2] * b[3], reverse=True)[:MAX_FACES]


def crop_face(rgb: np.ndarray, box: tuple[int, int, int, int]) -> Image.Image:
    x, y, w, h = box
    H, W = rgb.shape[:2]
    side = int(max(w, h) * (1 + 2 * MARGIN))
    cx, cy = x + w // 2, y + h // 2
    x0, y0 = max(0, cx - side // 2), max(0, cy - side // 2)
    x1, y1 = min(W, x0 + side), min(H, y0 + side)
    return Image.fromarray(rgb[y0:y1, x0:x1]).resize((FACE_SIZE, FACE_SIZE), Image.BICUBIC)


class FaceAnalyzer:
    def __init__(self, detector: Detector | None = None):
        self.detector = detector or Detector(
            env_var="FACENET_WEIGHTS", filename="facenet_df.pt",
            description="EfficientNet-B0 + FFT branch fine-tuned on face crops (FaceNet-DF)")

    @property
    def available(self) -> bool:
        return self.detector.available

    def analyze(self, rgb: np.ndarray) -> dict:
        boxes = detect_faces(rgb)
        H, W = rgb.shape[:2]
        faces = []
        for b in boxes:
            entry = {
                "box": {"x": b[0], "y": b[1], "w": b[2], "h": b[3]},
                # relative to the image (0-1), so the UI can draw boxes at any display size
                "rel": {"x": round(b[0] / W, 4), "y": round(b[1] / H, 4), "w": round(b[2] / W, 4), "h": round(b[3] / H, 4)},
            }
            if self.available:
                p = self.detector.predict(crop_face(rgb, b), with_cam=False)["synthetic_probability"]
                entry["synthetic_probability"] = round(p, 4)
            faces.append(entry)
        probs = [f["synthetic_probability"] for f in faces if "synthetic_probability" in f]
        return {
            "faces_found": len(faces),
            "faces": faces,
            "max_face_probability": round(max(probs), 4) if probs else None,
            "model": self.detector.info(),
        }
