"""In-memory grayscale decoding and native-coordinate preprocessing."""

import base64
from dataclasses import dataclass
from io import BytesIO

import numpy as np
from fastapi import HTTPException
from PIL import Image

from src.data.loader import validate_binary_mask
from src.data.normalization import NormalizationError, normalize_foreground
from src.data.roi import extract_roi
from src.models import PRACTICAL_MINIMUM
from .schemas import Preview, Upload


def png_base64(pixels: np.ndarray) -> str:
    buffer = BytesIO()
    Image.fromarray(pixels).save(buffer, format="PNG")
    return base64.b64encode(buffer.getvalue()).decode("ascii")


def decode(encoded: str, *, mask: bool = False) -> np.ndarray:
    try:
        payload = base64.b64decode(encoded, validate=True)
    except ValueError:
        raise HTTPException(422, "Invalid base64 file data.") from None
    if len(payload) > 1024 * 1024:
        raise HTTPException(413, "Each file must be at most 1 MiB.")
    formats = ("PNG",) if mask else ("PNG", "JPEG")
    modes = ("1", "L", "I;16") if mask else ("L", "I;16")
    try:
        with Image.open(BytesIO(payload), formats=formats) as image:
            if not all(PRACTICAL_MINIMUM <= side <= 512 for side in image.size):
                raise HTTPException(422, "Each side must be between 9 and 512 pixels.")
            if (image.mode not in modes
                    or "transparency" in image.info or getattr(image, "is_animated", False)
                    or image.getexif().get(274, 1) != 1):
                raise HTTPException(415, "Use a single grayscale image without transparency or orientation changes.")
            image.load()
            return np.asarray(image).copy()
    except (OSError, SyntaxError, ValueError, Image.DecompressionBombError):
        kind = "binary PNG mask" if mask else "grayscale PNG or JPEG"
        raise HTTPException(415, f"Expected a readable {kind}.") from None


@dataclass(frozen=True)
class Slice:
    image: np.ndarray
    foreground: np.ndarray
    mask: np.ndarray | None
    development: bool

    def require_mask(self):
        if self.mask is None:
            raise HTTPException(422, "This operation requires an aligned, nonempty expert tumor mask.")
        return self.mask

    def model_input(self, margin_percent: int | None):
        if margin_percent is None:
            return self.image[None], None
        image, _, crop = extract_roi(self.image, self.require_mask(), margin_percent)
        if min(image.shape) < PRACTICAL_MINIMUM:
            raise HTTPException(422, "The annotated ROI must be at least 9 pixels on each side.")
        box = crop.expanded_box
        return np.ascontiguousarray(image[None]), (box.left, box.top, image.shape[1], image.shape[0])


def prepare(image, mask, min_std, *, development):
    normalized = normalize_foreground(image, min_foreground_std=min_std)
    return Slice(normalized.image, normalized.foreground, mask, development)


def _decode_upload(source: Upload):
    image = decode(source.image_base64)
    mask = None
    if source.mask_base64 is not None:
        values = decode(source.mask_base64, mask=True)
        if np.all((values == 0) | (values == 255)):
            values = values == 255
        try:
            mask = validate_binary_mask(values, image.shape)
        except ValueError:
            raise HTTPException(422, "The mask must be binary and match the MRI dimensions.") from None
        if not mask.any():
            raise HTTPException(422, "The tumor mask is empty.")
    return image, mask


def _prepare_upload(image, mask, min_std: float) -> Slice:
    try:
        sample = prepare(image, mask, min_std, development=False)
    except NormalizationError:
        raise HTTPException(422, "The image needs nonzero foreground with varying intensity.") from None
    if np.unique(image[sample.foreground]).size < 8:
        raise HTTPException(422, "This image has too few grayscale levels. Choose an original brain MRI slice.")
    return sample


def uploaded(source: Upload, min_std: float) -> Slice:
    return _prepare_upload(*_decode_upload(source), min_std)


def preview(source: Upload, min_std: float, margin: int) -> Preview:
    """Return display-only pixels from the same validated decoder used for prediction."""
    image, mask = _decode_upload(source)
    sample = _prepare_upload(image, mask, min_std)
    box = None
    if mask is not None:
        _, box = sample.model_input(margin)
    window = float(np.percentile(image, 99.9)) or float(image.max())
    display = np.clip(np.rint(image.astype(np.float64) * (255 / window)), 0, 255)
    fill = np.clip(np.rint(image[sample.foreground].mean() * (255 / window)), 0, 255)
    return Preview(
        width=image.shape[1], height=image.shape[0], fill=int(fill), roi_xywh=box,
        image_png_base64=png_base64(display.astype(np.uint8)),
        mask_png_base64=None if mask is None else png_base64(mask.astype(np.uint8) * 255),
    )
