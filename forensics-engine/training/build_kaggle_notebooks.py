"""
Generate self-contained Kaggle notebooks (the engine source is embedded, so the
notebook does not need GitHub access).

    python training/build_kaggle_notebooks.py   ->  training/kaggle/*.ipynb
"""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "training" / "kaggle"
EMBED = [
    "forensics_engine/__init__.py",
    "forensics_engine/spectral.py",
    "forensics_engine/model.py",
    "forensics_engine/preprocess.py",
    "training/train_forensicnet.py",
]

JOBS = {
    "train_forensicnet_kaggle.ipynb": dict(
        title="ForensicNet - AI-generated image detector",
        dataset_name="AI-Generated Images vs Real Images",
        dataset_slug="tristanzhang32/ai-generated-images-vs-real-images",
        name="forensicnet", task="image", epochs=6, batch=64,
        detects="images made by Stable Diffusion, MidJourney and DALL-E vs real photos/art",
    ),
    "train_facenet_df_kaggle.ipynb": dict(
        title="FaceNet-DF - fake face detector",
        dataset_name="140k Real and Fake Faces",
        dataset_slug="xhlulu/140k-real-and-fake-faces",
        name="facenet_df", task="face", epochs=4, batch=64,
        detects="GAN-generated (StyleGAN) faces vs real FFHQ faces",
    ),
}


def md(text: str) -> dict:
    return {"cell_type": "markdown", "metadata": {}, "source": text.strip("\n").splitlines(keepends=True)}


def code(text: str) -> dict:
    return {"cell_type": "code", "metadata": {}, "execution_count": None, "outputs": [],
            "source": text.strip("\n").splitlines(keepends=True)}


def build(job: dict) -> dict:
    cells = [md(f"""
# {job['title']}

Part of **AI Media Forensics System v2**. Fine-tunes an ImageNet-pretrained
EfficientNet-B0 (+ FFT frequency branch) to detect {job['detects']}.

**Setup (one time):**
1. *Add Input* → search **{job['dataset_name']}** (`{job['dataset_slug']}`) → Add.
2. *Settings* → Accelerator **GPU T4 x2** (or P100) and **Internet ON** (needed for ImageNet weights).
3. *Save Version* → **Save & Run All (Commit)**. It runs in the background; you can close the tab.

When it finishes, download `/kaggle/working/out/{job['name']}.pt` from the *Output* tab and put it in
`forensics-engine/weights/` of the project.
""")]
    cells.append(code("""
import os, subprocess, torch
print("CUDA:", torch.cuda.is_available(), torch.cuda.get_device_name(0) if torch.cuda.is_available() else "")
print(subprocess.run("nproc; ls /kaggle/input", shell=True, capture_output=True, text=True).stdout)
os.makedirs("/kaggle/working/fe/forensics_engine", exist_ok=True)
os.makedirs("/kaggle/working/fe/training", exist_ok=True)
"""))
    for rel in EMBED:
        src = (ROOT / rel).read_text()
        cells.append(code(f"%%writefile /kaggle/working/fe/{rel}\n{src}"))
    cells.append(code(f"""
DATA = "/kaggle/input"   # the attached dataset is found automatically (folders named real/fake)
!python /kaggle/working/fe/training/train_forensicnet.py --data $DATA --out /kaggle/working/out \\
    --name {job['name']} --task {job['task']} --epochs {job['epochs']} --batch {job['batch']} --workers 4
"""))
    cells.append(code(f"""
import json
m = json.load(open("/kaggle/working/out/{job['name']}_metrics.json"))
print(json.dumps(m["summary"], indent=2))
for k, v in m["results"].items():
    if isinstance(v, dict):
        print(f"{{k:15s}} acc={{v['accuracy']}} f1={{v['f1']}} auc={{v['roc_auc']}} cm={{v['confusion_matrix']}}")
"""))
    cells.append(code(f"""
import matplotlib.pyplot as plt
h = m["history"]
fig, ax = plt.subplots(1, 2, figsize=(11, 4))
ax[0].plot([e["epoch"] for e in h], [e["train_loss"] for e in h], marker="o"); ax[0].set_title("train loss")
ax[1].plot([e["epoch"] for e in h], [e["roc_auc"] for e in h], marker="o", label="val AUC")
ax[1].plot([e["epoch"] for e in h], [e["accuracy"] for e in h], marker="o", label="val acc"); ax[1].legend()
ax[1].set_title("validation"); plt.tight_layout(); plt.savefig("/kaggle/working/out/{job['name']}_curves.png", dpi=120)
"""))
    return {"cells": cells, "metadata": {"kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"},
                                         "language_info": {"name": "python"}},
            "nbformat": 4, "nbformat_minor": 5}


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for fname, job in JOBS.items():
        (OUT / fname).write_text(json.dumps(build(job), indent=1))
        print("wrote", OUT / fname)
