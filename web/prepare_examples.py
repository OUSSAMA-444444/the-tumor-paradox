"""Render three local, display-only development figures from verified source data."""

import base64
import json
from io import BytesIO
from pathlib import Path

import numpy as np
from matplotlib.figure import Figure
from PIL import Image

from src.data.pipeline import PreprocessingPipeline


def viewer_slice(label, sample, crop):
    """Keep only windowed display pixels, geometry and the public class label."""
    image, mask = sample.image, sample.mask
    scale = 255 / np.percentile(image, 99.9)
    display = np.clip(np.rint(image * scale), 0, 255).astype(np.uint8)
    buffer = BytesIO()
    Image.fromarray(display).save(buffer, format="PNG")

    # Exact foreground pixel runs for clipping, separate interpolated outline for display.
    edges = np.diff(np.pad(mask.astype(np.int8), ((0, 0), (1, 1))), axis=1)
    rows, starts = np.where(edges == 1)
    _, ends = np.where(edges == -1)
    runs = "".join(f"M{x} {y}H{end}v1H{x}Z" for y, x, end in zip(rows, starts, ends, strict=True))
    axes = Figure().subplots()
    lines = axes.contour(np.pad(mask, 1), levels=[0.5]).allsegs[0]
    contour = "".join("M" + " ".join(f"{x-.5:g},{y-.5:g}" for x, y in line) + "Z" for line in lines)
    # Zero after foreground z-scoring corresponds to the original foreground mean.
    gray = int(np.clip(np.rint(image[image != 0].mean() * scale), 0, 255))
    box = crop.expanded_box
    return {
        "name": label.capitalize(), "width": image.shape[1], "height": image.shape[0],
        "image": "data:image/png;base64," + base64.b64encode(buffer.getvalue()).decode("ascii"),
        "mask": runs, "contour": contour, "fill": gray, "area": int(mask.sum()),
        "roi": [box.left, box.top, box.right - box.left, box.bottom - box.top],
    }


def main():
    root = Path(__file__).resolve().parents[1]
    pipeline = PreprocessingPipeline(root, verification_scope="development")
    development = pipeline.dataset("development")
    crops = pipeline.dataset("development", input_kind="roi", margin_percent=20)
    # Fixed illustration choices in manifest order, among masks covering >= 0.7%.
    choices = {"meningioma": 9, "glioma": 7, "pituitary tumor": 9}
    selected = {}
    for index, record in enumerate(development.records):
        label = record.tumor_class
        if label in selected:
            continue
        sample = development.load_raw(index, include_mask=True)
        if sample.mask is None or sample.mask.mean() < 0.007:
            continue
        choices[label] -= 1
        if choices[label] == 0:
            selected[label] = (sample, crops[index].metadata.crop)
        if len(selected) == len(choices):
            break
    if selected.keys() != choices.keys():
        raise ValueError("Missing development example")

    output = root / "web/frontend/src/examples.local"
    output.mkdir(exist_ok=True)
    slices = []
    for label in choices:
        sample, crop = selected[label]
        slices.append(viewer_slice(label, sample, crop))
        fig = Figure(figsize=(4, 4), dpi=96, facecolor="black")
        axes = fig.add_axes((0, 0, 1, 1))
        axes.set_axis_off()
        axes.imshow(sample.image, cmap="gray", vmin=0, vmax=np.percentile(sample.image, 99.9))
        axes.contour(sample.mask, levels=[0.5], colors=["#ff694a"], linewidths=1.6)
        fig.savefig(output / (label.replace(" ", "-") + ".png"), metadata={"Software": None})
    (output / "slices.json").write_text(json.dumps(slices), encoding="utf-8")
    print("Rendered three development figures and local viewer layers.")


if __name__ == "__main__":
    main()
