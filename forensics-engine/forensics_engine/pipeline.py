"""End-to-end analysis: decode -> classical forensics -> deep models -> verdict."""
from __future__ import annotations

import io
import os
import tempfile
import time

import cv2
import numpy as np
from PIL import Image, ImageOps

from . import classical
from .detector import Detector
from .faces import FaceAnalyzer

ENGINE_VERSION = "2.0.0"
UNCERTAIN_BAND = (0.40, 0.60)   # P(synthetic) inside this band -> "uncertain"
MAX_ANALYSIS_SIDE = int(os.environ.get("MAX_ANALYSIS_SIDE", "2048"))  # classical forensics resolution cap
DECODE_SHORT_SIDE = 1024        # = preprocess.MAX_SIDE, the largest short side the models see
VIDEO_FRAME_SIDE = 1280         # video frames are downscaled to this long side when read
# Optional cap for small servers: decoding 4K video alone needs ~150 MB (e.g. 2073600 = 1080p)
MAX_VIDEO_PIXELS = int(os.environ.get("MAX_VIDEO_PIXELS", "0")) or None
VIDEO_FRAMES = 16


class _Timer:
    def __init__(self, timings: dict, key: str):
        self.timings, self.key = timings, key

    def __enter__(self):
        self.t = time.perf_counter()

    def __exit__(self, *a):
        self.timings[self.key] = round((time.perf_counter() - self.t) * 1000, 1)


def combine(p_image: float | None, p_face: float | None) -> float | None:
    """
    Decision rule: media is as suspicious as its most suspicious evidence.
    A real photo with a GAN face pasted in should be flagged even if the rest
    of the image looks natural, so we take the max of the available models.
    """
    vals = [p for p in (p_image, p_face) if p is not None]
    return max(vals) if vals else None


def verdict(p_synth: float | None, ai_signatures: list[str]) -> tuple[str, float, list[str]]:
    if ai_signatures:
        return "synthetic", max(0.95, p_synth or 0.0), [
            "The file's metadata names an AI image generator. This is treated as decisive."]
    if p_synth is None:
        return "uncertain", 0.0, [
            "No trained neural network is loaded, so the engine gives no verdict. "
            "The signal measurements are still shown."]
    lo, hi = UNCERTAIN_BAND
    if lo <= p_synth <= hi:
        return "uncertain", round(max(p_synth, 1 - p_synth), 4), [
            f"The models put the chance of AI generation at {p_synth:.0%}, inside the {lo:.0%} to {hi:.0%} "
            "range where the engine does not commit to a verdict."]
    pred = "synthetic" if p_synth > hi else "real"
    return pred, p_synth if pred == "synthetic" else 1 - p_synth, []


class ForensicsPipeline:
    def __init__(self, detector: Detector | None = None, faces: FaceAnalyzer | None = None):
        self.detector = detector or Detector()
        self.faces = faces or FaceAnalyzer()

    def models_info(self) -> dict:
        return {"image": self.detector.info(), "face": self.faces.detector.info()}

    # ------------------------------------------------------------------ image
    def analyze_image(self, raw: bytes) -> dict:
        t0 = time.perf_counter()
        tm: dict = {}

        img = Image.open(io.BytesIO(raw))
        orig_size = img.size
        with _Timer(tm, "metadata"):
            metadata = classical.metadata_analysis(img, raw)   # header only: EXIF, text chunks, quant tables
        metadata["width"], metadata["height"] = orig_size
        with _Timer(tm, "decode"):
            # Big JPEGs are decoded straight at reduced scale (DCT scaling): the models never
            # look above a 1024 px short side, and a 12 MP photo would otherwise need ~150 MB.
            short = min(orig_size)
            if img.format == "JPEG" and short > 2 * DECODE_SHORT_SIDE:
                s = DECODE_SHORT_SIDE / short
                img.draft("RGB", (int(np.ceil(orig_size[0] * s)), int(np.ceil(orig_size[1] * s))))
            img.load()
            rgb_img = ImageOps.exif_transpose(img).convert("RGB")
            img.close()

        work = rgb_img
        if max(work.size) > MAX_ANALYSIS_SIDE:
            work = work.copy()
            work.thumbnail((MAX_ANALYSIS_SIDE, MAX_ANALYSIS_SIDE), Image.LANCZOS)
        rgb = np.ascontiguousarray(np.asarray(work))

        with _Timer(tm, "ela"):
            ela = classical.ela_analysis(rgb)
        with _Timer(tm, "noise_residual"):
            noise = classical.noise_analysis(rgb)
        with _Timer(tm, "frequency"):
            freq = classical.frequency_analysis(rgb)
        with _Timer(tm, "faces"):
            faces = self.faces.analyze(rgb)

        model_out = None
        if self.detector.available:
            with _Timer(tm, "image_model"):
                model_out = self.detector.predict(rgb_img, with_cam=True)

        p_img = model_out["synthetic_probability"] if model_out else None
        p_face = faces["max_face_probability"]
        p = combine(p_img, p_face)
        prediction, confidence, reasons = verdict(p, metadata["ai_signatures"])

        evidence = list(reasons)
        if p_img is not None:
            evidence.append(f"The image model rates the whole picture {p_img:.0%} likely to be AI-generated.")
        if faces["faces_found"]:
            if p_face is not None:
                n = faces["faces_found"]
                evidence.append(f"{n} face{'s' if n > 1 else ''} found; the most suspicious is rated {p_face:.0%} likely to be generated.")
            else:
                evidence.append(f"{faces['faces_found']} face(s) found, but the face model is not loaded.")
        evidence += metadata["findings"]
        if freq["periodic_artifact_flag"]:
            evidence.append(f"{freq['spectral_peak_count']} isolated spikes in the frequency spectrum, a pattern typical of up-sampling layers.")
        if noise["low_noise_flag"]:
            evidence.append("Almost no camera sensor noise: the image is unusually smooth.")
        if ela["outlier_block_ratio"] > 0.05:
            evidence.append(f"{ela['outlier_block_ratio']:.0%} of the image re-compresses unusually, which can indicate local edits.")

        use_cam = bool(model_out and "gradcam" in model_out)
        tm["total"] = round((time.perf_counter() - t0) * 1000, 1)
        return {
            "engine_version": ENGINE_VERSION,
            "media_type": "image",
            "prediction": prediction,
            "confidence": round(float(confidence), 4),
            "synthetic_probability": None if p is None else round(p, 4),
            "scores": {
                "ai_generation": None if p_img is None else round(p_img, 4),
                "face_deepfake": p_face,
                "manipulation_heuristic": round(0.5 * ela["inconsistency"] + 0.5 * noise["inconsistency"], 4),
                "ela_inconsistency": ela["inconsistency"],
                "noise_inconsistency": noise["inconsistency"],
                "noise_residual_level": noise["residual_level"],
                "frequency_high_energy": freq["high_freq_energy"],
                "spectral_peaks": freq["spectral_peak_count"],
                "metadata_ai_signature": bool(metadata["ai_signatures"]),
            },
            "models": self.models_info() | ({"image_tiles": model_out["tile_probabilities"]} if model_out else {}),
            "heatmap": {"source": "gradcam" if use_cam else "ela",
                        "grid": model_out["gradcam"] if use_cam else ela["map"]},
            "faces": faces["faces"],
            "evidence": evidence,
            "metadata": metadata,
            "ela": {k: v for k, v in ela.items() if k != "map"},
            "noise": {k: v for k, v in noise.items() if k != "map"},
            "frequency": freq,
            "timings_ms": tm,
        }

    # ------------------------------------------------------------------ video
    def analyze_video(self, raw: bytes, suffix: str = ".mp4", n_frames: int = VIDEO_FRAMES) -> dict:
        """Score evenly sampled frames with the image + face models and aggregate."""
        t0 = time.perf_counter()
        with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as f:
            f.write(raw)
            path = f.name
        try:
            cap = cv2.VideoCapture(path)
            total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or 0
            fps = cap.get(cv2.CAP_PROP_FPS) or 0.0
            w, h = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)), int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
            if total <= 0:
                raise ValueError("Could not read video frames (unsupported codec?)")
            if MAX_VIDEO_PIXELS and w * h > MAX_VIDEO_PIXELS:
                cap.release()
                raise ValueError(f"This server accepts videos up to 1080p; this one is {w}x{h}. "
                                 "Please upload a smaller version.")
            frames = []
            for i in np.linspace(0, total - 1, min(n_frames, total)).astype(int):
                cap.set(cv2.CAP_PROP_POS_FRAMES, int(i))
                ok, fr = cap.read()
                if ok:
                    if max(fr.shape[:2]) > VIDEO_FRAME_SIDE:   # 16 raw 4K frames would be ~400 MB
                        k = VIDEO_FRAME_SIDE / max(fr.shape[:2])
                        fr = cv2.resize(fr, (round(fr.shape[1] * k), round(fr.shape[0] * k)), interpolation=cv2.INTER_AREA)
                    frames.append((int(i), np.ascontiguousarray(cv2.cvtColor(fr, cv2.COLOR_BGR2RGB))))
            cap.release()
        finally:
            os.unlink(path)
        if not frames:
            raise ValueError("No decodable frames")

        per_frame = []
        for i, fr in frames:
            e = {"frame": i, "time_s": round(i / fps, 2) if fps else None}
            if self.detector.available:
                e["image_probability"] = round(
                    self.detector.predict(Image.fromarray(fr), with_cam=False)["synthetic_probability"], 4)
            fa = self.faces.analyze(fr)
            e["faces_found"] = fa["faces_found"]
            e["face_probability"] = fa["max_face_probability"]
            e["synthetic_probability"] = combine(e.get("image_probability"), e["face_probability"])
            per_frame.append(e)

        probs = [f["synthetic_probability"] for f in per_frame if f["synthetic_probability"] is not None]
        img_p = [f["image_probability"] for f in per_frame if f.get("image_probability") is not None]
        face_p = [f["face_probability"] for f in per_frame if f.get("face_probability") is not None]
        p = float(np.mean(probs)) if probs else None
        prediction, confidence, reasons = verdict(p, [])
        mid = frames[len(frames) // 2][1]
        freq = classical.frequency_analysis(mid)
        noise = classical.noise_analysis(mid)
        face_frames = sum(1 for f in per_frame if f["faces_found"])

        evidence = reasons + [
            f"{len(per_frame)} frames were analysed; {face_frames} contained faces.",
            "The video score is the average of the per-frame scores."]
        if probs:
            evidence.append(f"Frame scores range from {min(probs):.0%} to {max(probs):.0%}.")

        return {
            "engine_version": ENGINE_VERSION,
            "media_type": "video",
            "prediction": prediction,
            "confidence": round(float(confidence), 4),
            "synthetic_probability": None if p is None else round(p, 4),
            "scores": {
                "ai_generation": (round(float(np.mean(img_p)), 4) if img_p else None),
                "face_deepfake": (round(float(max(face_p)), 4) if face_p else None),
                "frame_max": round(max(probs), 4) if probs else None,
                "frame_std": round(float(np.std(probs)), 4) if probs else None,
                "noise_inconsistency": noise["inconsistency"],
                "frequency_high_energy": freq["high_freq_energy"],
                "spectral_peaks": freq["spectral_peak_count"],
            },
            "models": self.models_info(),
            "video": {"frames_total": total, "fps": round(fps, 2), "width": w, "height": h,
                      "duration_s": round(total / fps, 2) if fps else None, "frames_analyzed": per_frame},
            "metadata": {"width": w, "height": h},
            "heatmap": {"source": "none", "grid": None},
            "evidence": evidence,
            "frequency": freq,
            "noise": {k: v for k, v in noise.items() if k != "map"},
            "timings_ms": {"total": round((time.perf_counter() - t0) * 1000, 1)},
        }
