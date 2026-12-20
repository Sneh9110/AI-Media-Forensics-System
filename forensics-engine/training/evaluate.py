"""
Evaluate a trained checkpoint on any labelled folder (paths containing real/fake folder names).

    python training/evaluate.py --weights weights/forensicnet.pt --data /path/to/eval_set
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import torch
from torch.utils.data import DataLoader

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from forensics_engine.model import load_checkpoint  # noqa: E402
from train_forensicnet import IMG_EXT, ForensicDataset, label_from_path, metrics, predict  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--weights", required=True)
    ap.add_argument("--data", required=True)
    ap.add_argument("--batch", type=int, default=32)
    ap.add_argument("--workers", type=int, default=2)
    ap.add_argument("--perturb", choices=["jpeg75", "resize50"], default=None)
    args = ap.parse_args()

    items = [(str(p), y) for p in Path(args.data).rglob("*")
             if p.suffix.lower() in IMG_EXT and (y := label_from_path(p)) is not None]
    if not items:
        sys.exit("No labelled images found (folder names must include real/fake).")
    device = "cuda" if torch.cuda.is_available() else "cpu"
    model, T, info = load_checkpoint(args.weights, device)
    dl = DataLoader(ForensicDataset(items, model.cfg, False, args.perturb), batch_size=args.batch,
                    num_workers=args.workers)
    logits, labels = predict(model, dl, device)
    print(json.dumps({"checkpoint": info, "eval": metrics(logits, labels, T)}, indent=2))


if __name__ == "__main__":
    main()
