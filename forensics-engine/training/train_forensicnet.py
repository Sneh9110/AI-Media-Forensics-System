"""
Train ForensicNet (EfficientNet-B0 + FFT spectrum branch) to detect AI-generated images.

Works with any dataset laid out as folders whose path contains a "real"-type and a
"fake"-type directory name, e.g.

    data/train/real/*.jpg   data/train/fake/*.png
    data/test/REAL/...      data/test/FAKE/...

If a "test" (or "val"/"valid") folder exists it is used; otherwise a stratified
split is made. Designed to run on a free Kaggle / Colab GPU.

Example (Kaggle notebook cell):
    !python forensics-engine/training/train_forensicnet.py \
        --data /kaggle/input/ai-generated-images-vs-real-images --out /kaggle/working --epochs 6
"""
from __future__ import annotations

import argparse
import io
import json
import os
import random
import sys
import time
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from PIL import Image, ImageFilter
from sklearn.metrics import accuracy_score, confusion_matrix, f1_score, precision_score, recall_score, roc_auc_score
from torch.utils.data import DataLoader, Dataset
from tqdm import tqdm

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from forensics_engine.model import ForensicNet, ModelConfig, save_checkpoint  # noqa: E402
from forensics_engine.preprocess import crop_to_inputs, normalize_size  # noqa: E402

IMG_EXT = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}
FAKE_NAMES = {"fake", "fakes", "ai", "ai_generated", "aigenerated", "synthetic", "generated", "1_fake", "1"}
REAL_NAMES = {"real", "reals", "human", "authentic", "natural", "0_real", "0"}
TEST_NAMES = {"test", "testing"}
VAL_NAMES = {"val", "valid", "validation"}


# --------------------------------------------------------------------------- #
# Data
# --------------------------------------------------------------------------- #
def label_from_path(p: Path) -> int | None:
    for part in reversed([s.lower() for s in p.parts[:-1]]):
        if part in FAKE_NAMES:
            return 1
        if part in REAL_NAMES:
            return 0
    return None


def split_from_path(p: Path, root: Path) -> str:
    parts = {s.lower() for s in p.relative_to(root).parts[:-1]}
    if parts & TEST_NAMES:
        return "test"
    if parts & VAL_NAMES:
        return "val"
    return "train"


def scan(root: Path, limit: int | None, seed: int) -> dict[str, list[tuple[str, int]]]:
    splits: dict[str, list[tuple[str, int]]] = {"train": [], "val": [], "test": []}
    for p in root.rglob("*"):
        if p.suffix.lower() in IMG_EXT:
            y = label_from_path(p)
            if y is not None:
                splits[split_from_path(p, root)].append((str(p), y))

    rng = random.Random(seed)
    for k in splits:
        rng.shuffle(splits[k])

    def carve(src: list, frac: float) -> tuple[list, list]:
        by = {0: [s for s in src if s[1] == 0], 1: [s for s in src if s[1] == 1]}
        a, b = [], []
        for items in by.values():
            n = int(len(items) * frac)
            b += items[:n]
            a += items[n:]
        return a, b

    if not splits["test"]:
        splits["train"], splits["test"] = carve(splits["train"], 0.15)
    if not splits["val"]:
        splits["train"], splits["val"] = carve(splits["train"], 0.10)

    if limit:  # quick experiments: balanced subsample
        for k, frac in (("train", 1.0), ("val", 0.2), ("test", 0.2)):
            n = max(2, int(limit * frac))
            by0 = [s for s in splits[k] if s[1] == 0][: n // 2]
            by1 = [s for s in splits[k] if s[1] == 1][: n // 2]
            splits[k] = by0 + by1
            rng.shuffle(splits[k])
    return splits


def jpeg(img: Image.Image, q: int) -> Image.Image:
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=q)
    return Image.open(io.BytesIO(buf.getvalue())).convert("RGB")


class ForensicDataset(Dataset):
    """
    Augmentations follow Wang et al. (CVPR 2020) "CNN-generated images are
    surprisingly easy to spot... for now": random JPEG + blur make the model
    robust and stop it learning the trivial "PNG = fake, JPEG = real" shortcut.
    """

    def __init__(self, items, cfg: ModelConfig, train: bool, perturb: str | None = None):
        self.items, self.cfg, self.train, self.perturb = items, cfg, train, perturb

    def __len__(self):
        return len(self.items)

    def __getitem__(self, i):
        path, y = self.items[i]
        try:
            img = Image.open(path)
            img.draft("RGB", (2048, 2048))  # fast DCT-domain downscale for huge JPEGs; final resize is shared
            img = img.convert("RGB")
        except Exception:
            img = Image.new("RGB", (256, 256))
        if self.perturb == "jpeg75":
            img = jpeg(img, 75)
        elif self.perturb == "resize50":
            img = img.resize((max(64, img.width // 2), max(64, img.height // 2)), Image.BILINEAR)

        if self.train:
            if random.random() < 0.8:
                img = jpeg(img, random.randint(60, 100))
            if random.random() < 0.1:
                img = img.filter(ImageFilter.GaussianBlur(radius=random.uniform(0.1, 1.5)))
            if random.random() < 0.5:
                img = img.transpose(Image.FLIP_LEFT_RIGHT)

        img = normalize_size(img)
        rgb = np.asarray(img)
        h, w = rgb.shape[:2]
        cs = self.cfg.crop_size
        if self.train:
            y0, x0 = random.randint(0, h - cs), random.randint(0, w - cs)
        else:
            y0, x0 = (h - cs) // 2, (w - cs) // 2
        x, spec = crop_to_inputs(np.ascontiguousarray(rgb[y0:y0 + cs, x0:x0 + cs]), self.cfg.spectrum_bins)
        return x, spec, torch.tensor(float(y))


# --------------------------------------------------------------------------- #
# Train / eval
# --------------------------------------------------------------------------- #
@torch.no_grad()
def predict(model, loader, device):
    model.eval()
    logits, labels = [], []
    for x, s, y in tqdm(loader, desc="eval", leave=False):
        with torch.autocast(device_type=device, enabled=device == "cuda"):
            out = model(x.to(device, non_blocking=True), s.to(device, non_blocking=True))
        logits.append(out.float().cpu())
        labels.append(y)
    return torch.cat(logits), torch.cat(labels)


def metrics(logits: torch.Tensor, labels: torch.Tensor, T: float = 1.0) -> dict:
    p = torch.sigmoid(logits / T).numpy()
    y = labels.numpy().astype(int)
    yhat = (p >= 0.5).astype(int)
    tn, fp, fn, tp = confusion_matrix(y, yhat, labels=[0, 1]).ravel()
    return {
        "n": int(len(y)),
        "accuracy": round(float(accuracy_score(y, yhat)), 4),
        "precision": round(float(precision_score(y, yhat, zero_division=0)), 4),
        "recall": round(float(recall_score(y, yhat, zero_division=0)), 4),
        "f1": round(float(f1_score(y, yhat, zero_division=0)), 4),
        "roc_auc": round(float(roc_auc_score(y, p)), 4) if len(set(y)) > 1 else None,
        "confusion_matrix": {"tn": int(tn), "fp": int(fp), "fn": int(fn), "tp": int(tp)},
    }


def fit_temperature(logits: torch.Tensor, labels: torch.Tensor) -> float:
    """Temperature scaling (Guo et al., 2017) so confidences are calibrated."""
    log_t = torch.zeros(1, requires_grad=True)
    opt = torch.optim.LBFGS([log_t], lr=0.1, max_iter=100)

    def closure():
        opt.zero_grad()
        loss = F.binary_cross_entropy_with_logits(logits / log_t.exp(), labels)
        loss.backward()
        return loss

    opt.step(closure)
    return float(log_t.exp().clamp(0.05, 20).item())


def _dataset_name(root: Path) -> str:
    """'/kaggle/input' -> the attached dataset's folder name, else the path's last part."""
    subs = [d.name for d in root.iterdir() if d.is_dir()] if root.is_dir() else []
    return subs[0] if root.name == "input" and len(subs) == 1 else root.name


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True, help="dataset root")
    ap.add_argument("--out", default="weights")
    ap.add_argument("--name", default="forensicnet", help="output file stem: <name>.pt, <name>_metrics.json")
    ap.add_argument("--task", default="image", choices=["image", "face"], help="recorded in the checkpoint")
    ap.add_argument("--epochs", type=int, default=6)
    ap.add_argument("--batch", type=int, default=64)
    ap.add_argument("--lr", type=float, default=3e-4)
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--limit", type=int, default=None, help="use only N training images (quick test)")
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--no-pretrained", action="store_true", help="(offline tests only)")
    args = ap.parse_args()

    random.seed(args.seed); np.random.seed(args.seed); torch.manual_seed(args.seed)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    out = Path(args.out); out.mkdir(parents=True, exist_ok=True)

    splits = scan(Path(args.data), args.limit, args.seed)
    for k, v in splits.items():
        print(f"{k:5s}: {len(v):6d} images  (fake={sum(y for _, y in v)}, real={sum(1 - y for _, y in v)})")
    if not splits["train"]:
        sys.exit("No labelled images found. Folder names must include real/fake (see docstring).")

    cfg = ModelConfig()
    model = ForensicNet(cfg, pretrained_backbone=not args.no_pretrained).to(device)

    dl = lambda items, train, perturb=None: DataLoader(  # noqa: E731
        ForensicDataset(items, cfg, train, perturb), batch_size=args.batch, shuffle=train,
        num_workers=args.workers, pin_memory=device == "cuda", drop_last=train and len(items) > args.batch)
    train_dl, val_dl = dl(splits["train"], True), dl(splits["val"], False)

    # lower LR for the pretrained backbone, higher for the new layers
    opt = torch.optim.AdamW([
        {"params": model.features.parameters(), "lr": args.lr / 3},
        {"params": list(model.freq_branch.parameters()) + list(model.head.parameters()), "lr": args.lr},
    ], weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.OneCycleLR(
        opt, max_lr=[args.lr / 3, args.lr], total_steps=args.epochs * max(1, len(train_dl)), pct_start=0.15)
    scaler = torch.amp.GradScaler("cuda", enabled=device == "cuda")
    loss_fn = nn.BCEWithLogitsLoss()

    history, best_auc, best_path = [], -1.0, out / f"{args.name}_best_state.pt"
    for epoch in range(1, args.epochs + 1):
        model.train()
        t0, running, seen = time.time(), 0.0, 0
        for x, s, y in tqdm(train_dl, desc=f"epoch {epoch}/{args.epochs}"):
            x, s, y = x.to(device, non_blocking=True), s.to(device, non_blocking=True), y.to(device)
            opt.zero_grad(set_to_none=True)
            with torch.autocast(device_type=device, enabled=device == "cuda"):
                loss = loss_fn(model(x, s), y)
            scaler.scale(loss).backward()
            scaler.step(opt)
            scaler.update()
            sched.step()
            running += loss.item() * len(y); seen += len(y)

        vl, vy = predict(model, val_dl, device)
        vm = metrics(vl, vy)
        vm.update(epoch=epoch, train_loss=round(running / max(seen, 1), 4), minutes=round((time.time() - t0) / 60, 1))
        history.append(vm)
        print(json.dumps(vm))
        score = vm["roc_auc"] if vm["roc_auc"] is not None else vm["accuracy"]
        if score > best_auc:
            best_auc = score
            torch.save(model.state_dict(), best_path)

    model.load_state_dict(torch.load(best_path, map_location=device))
    vl, vy = predict(model, val_dl, device)
    T = fit_temperature(vl, vy)
    print(f"temperature = {T:.3f}")

    results = {"temperature": T, "val": metrics(vl, vy, T)}
    for name, perturb in (("test", None), ("test_jpeg75", "jpeg75"), ("test_resize50", "resize50")):
        tl, ty = predict(model, dl(splits["test"], False, perturb), device)
        results[name] = metrics(tl, ty, T)
        print(name, json.dumps(results[name]))

    summary = {
        "task": args.task,
        "dataset": _dataset_name(Path(args.data)),
        "split_sizes": {k: len(v) for k, v in splits.items()},
        "epochs": args.epochs,
        "test_accuracy": results["test"]["accuracy"],
        "test_roc_auc": results["test"]["roc_auc"],
        "test_f1": results["test"]["f1"],
        "trained_at": time.strftime("%Y-%m-%d %H:%M"),
    }
    save_checkpoint(str(out / f"{args.name}.pt"), model.cpu(), T, summary)
    (out / f"{args.name}_metrics.json").write_text(
        json.dumps({"summary": summary, "results": results, "history": history}, indent=2))
    best_path.unlink(missing_ok=True)
    print(f"\nSaved {out / (args.name + '.pt')} and {out / (args.name + '_metrics.json')}")


if __name__ == "__main__":
    main()
