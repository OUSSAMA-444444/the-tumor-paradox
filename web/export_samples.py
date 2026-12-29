"""Export only the three fixed development pairs for on-device experiments."""

import base64
import hashlib
import json
from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image

from src.data.pipeline import PreprocessingPipeline
from web.examples import development_examples


def png(values: np.ndarray) -> bytes:
    """Serialize only pixel values, preserving the original grid and intensities."""
    buffer = BytesIO()
    Image.fromarray(values).save(buffer, format="PNG")
    with Image.open(buffer) as decoded:
        if decoded.info or not np.array_equal(np.asarray(decoded), values):
            raise ValueError("Unexpected PNG metadata or changed pixels")
    return buffer.getvalue()


def main():
    root = Path(__file__).resolve().parents[1]
    pipeline = PreprocessingPipeline(root, verification_scope="development")
    frontend = root / "web/frontend"
    files = {}
    for label, (_, sample) in development_examples(pipeline).items():
        image = sample.image.astype(np.uint16)
        mask = sample.mask
        if not np.array_equal(image, sample.image):
            raise ValueError("Slice cannot be represented losslessly as uint16")
        if mask is None or mask.dtype != np.bool_ or mask.shape != image.shape or not mask.any():
            raise ValueError("Expected an aligned, nonempty binary mask")
        name = label.replace(" ", "-")
        files[f"{name}.png"] = png(image)
        files[f"{name}-mask.png"] = png(mask)

    directory = frontend / "public/samples"
    directory.mkdir(exist_ok=True)
    integrity = {}
    for filename, data in files.items():
        (directory / filename).write_bytes(data)
        digest = hashlib.sha256(data).digest()
        integrity[filename] = "sha256-" + base64.b64encode(digest).decode("ascii")
    (frontend / "src/experiments/samples.json").write_text(
        json.dumps(integrity, indent=2) + "\n", encoding="utf-8"
    )


if __name__ == "__main__":
    main()
