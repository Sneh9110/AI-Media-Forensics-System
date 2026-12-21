"""
Convert a trained ForensicNet checkpoint (.pt) to ONNX for lightweight CPU serving.

    python -m forensics_engine.export_onnx weights/forensicnet.pt weights/forensicnet.onnx

The exported graph has two outputs:
  logit : (B,)      raw "synthetic" logit (divide by the stored temperature, then sigmoid)
  cam   : (B, h, w) Grad-CAM map on the last EfficientNet block

Grad-CAM is computed inside the graph without autograd. The fusion head is
Linear -> ReLU -> Linear on the concatenation [avgpool(fmap), freq], so the
gradient of the logit w.r.t. fmap[k, i, j] is the same at every position:
    d logit / d fmap[k,i,j] = g_k / (h*w),   g = (W2 * relu'(h1)) @ W1[:, :1280]
Grad-CAM's channel weight (the spatial mean of that gradient) is therefore
exactly g_k / (h*w), and cam = ReLU(sum_k weight_k * fmap_k). This matches the
PyTorch hook-based Grad-CAM to float precision (checked in the tests).

Temperature, config and training metrics travel in the ONNX metadata, so one
file is all the server needs. Only this script needs PyTorch; serving does not.
"""
from __future__ import annotations

import argparse
import json

import torch
import torch.nn as nn

from .model import ForensicNet, load_checkpoint


class _ForensicNetWithCam(nn.Module):
    def __init__(self, net: ForensicNet):
        super().__init__()
        self.net = net
        self.lin1 = net.head[1]   # Linear(rgb + freq -> 256)
        self.lin2 = net.head[4]   # Linear(256 -> 1)
        self.rgb_dim = self.lin1.in_features - net.cfg.freq_dim

    def forward(self, image: torch.Tensor, spectrum: torch.Tensor):
        fmap = self.net.features(image)                       # B x C x h x w
        rgb = torch.flatten(self.net.pool(fmap), 1)
        freq = self.net.freq_branch(spectrum)
        h1 = self.lin1(torch.cat([rgb, freq], dim=1))         # B x 256
        logit = self.lin2(torch.relu(h1)).squeeze(1)

        mask = (h1 > 0).to(h1.dtype)                          # ReLU derivative
        g = (mask * self.lin2.weight[0]) @ self.lin1.weight[:, : self.rgb_dim]  # B x C
        hw = fmap.shape[2] * fmap.shape[3]
        cam = torch.relu((g[:, :, None, None] * fmap).sum(dim=1) / hw)
        return logit, cam


def export(pt_path: str, onnx_path: str, opset: int = 17) -> None:
    import onnx

    model, temperature, metrics = load_checkpoint(pt_path, "cpu")
    wrapped = _ForensicNetWithCam(model).eval()
    cs, bins = model.cfg.crop_size, model.cfg.spectrum_bins
    dummy = (torch.randn(2, 3, cs, cs), torch.randn(2, bins))
    torch.onnx.export(
        wrapped, dummy, onnx_path,
        input_names=["image", "spectrum"], output_names=["logit", "cam"],
        dynamic_axes={"image": {0: "batch"}, "spectrum": {0: "batch"}, "logit": {0: "batch"}, "cam": {0: "batch"}},
        opset_version=opset, do_constant_folding=True, dynamo=False,
    )
    m = onnx.load(onnx_path)
    meta = {
        "config": json.dumps(model.cfg.to_dict()),
        "temperature": str(float(temperature)),
        "metrics": json.dumps(metrics),
        "arch": "ForensicNet-EfficientNetB0-FFT",
        "source_checkpoint": pt_path.replace("\\", "/").split("/")[-1],
    }
    del m.metadata_props[:]
    for k, v in meta.items():
        p = m.metadata_props.add()
        p.key, p.value = k, v
    onnx.checker.check_model(m)
    onnx.save(m, onnx_path)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("checkpoint")
    ap.add_argument("output")
    a = ap.parse_args()
    export(a.checkpoint, a.output)
    print(f"wrote {a.output}")


if __name__ == "__main__":
    main()
