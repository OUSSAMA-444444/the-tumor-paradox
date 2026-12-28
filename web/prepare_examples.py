"""Render three local, display-only development figures from verified source data."""

from pathlib import Path

import numpy as np
from matplotlib.figure import Figure

from src.data.pipeline import PreprocessingPipeline


def main():
    root = Path(__file__).resolve().parents[1]
    pipeline = PreprocessingPipeline(root, verification_scope="development")
    development = pipeline.dataset("development")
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
            selected[label] = sample
        if len(selected) == len(choices):
            break
    if selected.keys() != choices.keys():
        raise ValueError("Missing development example")

    output = root / "web/frontend/src/examples.local"
    output.mkdir(exist_ok=True)
    for label, sample in selected.items():
        fig = Figure(figsize=(4, 4), dpi=96, facecolor="black")
        axes = fig.add_axes((0, 0, 1, 1))
        axes.set_axis_off()
        axes.imshow(sample.image, cmap="gray", vmin=0, vmax=np.percentile(sample.image, 99.9))
        axes.contour(sample.mask, levels=[0.5], colors=["#ff694a"], linewidths=1.6)
        fig.savefig(output / (label.replace(" ", "-") + ".png"), metadata={"Software": None})
    print("Rendered three local development figures.")


if __name__ == "__main__":
    main()
