"""Export the released MobileNet checkpoint for browser experiments."""

import hashlib
import json
import sys
from pathlib import Path

import onnx
import torch
from torch import nn
from torch.nn import functional as F

ROOT = Path(__file__).resolve().parents[1]
FINE_TUNING = ROOT / "fine_tuning"
sys.path.insert(0, str(FINE_TUNING))

from data import IMAGE_SIZE, ROI_MARGIN
from training import WEIGHTS, model_parts


class BrowserMobileNet(nn.Module):
    def __init__(self, encoder, tail):
        super().__init__()
        self.encoder = encoder
        self.features = tail[0]
        self.head = tail[-1]
        transform = WEIGHTS.transforms()
        self.register_buffer("mean", torch.tensor(transform.mean).view(1, 3, 1, 1))
        self.register_buffer("std", torch.tensor(transform.std).view(1, 3, 1, 1))

    def forward(self, image):
        features = self.features(self.encoder((image / 255 - self.mean) / self.std))
        probabilities = self.head(features.mean(dim=(2, 3))).softmax(dim=1)
        # With global average pooling, each class weight contributes w / (H * W) to Grad-CAM.
        area = features.shape[2] * features.shape[3]
        maps = F.conv2d(features, self.head.weight[:, :, None, None] / area).relu()
        return probabilities, F.interpolate(maps, size=(IMAGE_SIZE, IMAGE_SIZE), mode="bilinear", align_corners=False)


def load_model():
    artifacts = FINE_TUNING / "artifacts"
    metadata = json.loads((artifacts / "progressive_results.json").read_text(encoding="utf-8"))
    checkpoint = artifacts / "roi_imagenet.pt"
    if hashlib.sha256(checkpoint.read_bytes()).hexdigest() != metadata["checkpoint_sha256"]:
        raise ValueError("The checkpoint does not match the released fine-tuning record.")

    encoder, tail = model_parts(metadata["seed"], None, "cpu")
    weights = torch.load(checkpoint, map_location="cpu", weights_only=True)
    encoder.load_state_dict(weights["encoder"])
    tail.load_state_dict(weights["tail"])
    return BrowserMobileNet(encoder, tail).eval(), metadata


def main():
    torch.set_num_threads(2)
    network, metadata = load_model()
    frontend = ROOT / "web/frontend"
    path = frontend / "public/models/MNV3.onnx"
    torch.onnx.export(
        network, (torch.zeros(1, 1, IMAGE_SIZE, IMAGE_SIZE),), path,
        input_names=["image"], output_names=["probabilities", "heatmaps"],
        opset_version=17, dynamo=False,
    )
    onnx.checker.check_model(path, full_check=True)
    test = metadata["test"]
    scores = test["arms"]["roi_imagenet"]
    manifest = {
        "model": {
            "id": "MNV3",
            "input_kind": "roi",
            "pooling": "aap",
            "parameters": sum(p.numel() for p in network.parameters()),
            "epoch": metadata["stages"]["fine_tuning"]["best_epoch"],
        },
        "inputSize": IMAGE_SIZE,
        "marginPercent": round(ROI_MARGIN * 100),
        "frozenParameters": sum(p.numel() for p in network.encoder.parameters()),
        "test": {
            "patients": test["patients"],
            "slices": test["slices"],
            "accuracy": scores["accuracy"],
            "macroF1": scores["macro_f1"],
            "correct": sum(row[i] for i, row in enumerate(scores["confusion_matrix"])),
        },
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
    }
    (frontend / "src/experiments/mobilenet.json").write_text(
        json.dumps(manifest, indent=2) + "\n", encoding="utf-8"
    )


if __name__ == "__main__":
    main()
