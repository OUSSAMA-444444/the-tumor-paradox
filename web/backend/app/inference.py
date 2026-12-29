"""One verified, immutable four-model runtime for the local web service."""

from pathlib import Path
from threading import Lock
from time import perf_counter

import numpy as np
import torch
from fastapi import HTTPException

from scripts.evaluate_phase7 import load_phase7_models
from src.data.pipeline import PreprocessingPipeline
from src.data.roi import tight_tumor_box
from src.evaluation.metrics import CLASS_ORDER
from src.evaluation.phase7 import CONDITIONS, grad_cam, matched_control, zero_occlusion
from web.examples import development_examples
from .images import Slice, png_base64, prepare, uploaded
from .schemas import (
    Architecture, Catalog, Example, ExampleInput, Explain, Heatmap, Occlude,
    OcclusionResult, Prediction, Upload,
)

ROOT = Path(__file__).resolve().parents[3]


class Runtime:
    def __init__(self, archive: Path, device: str):
        if device not in ("cpu", "cuda") or (device == "cuda" and not torch.cuda.is_available()):
            raise ValueError("Requested device unavailable.")
        frozen, evaluation, _ = load_phase7_models(ROOT, archive)
        pipeline = PreprocessingPipeline(ROOT, verification_scope="development")
        if any(digest != pipeline.integrity.dataset_content_sha256 for _, _, digest in frozen.values()):
            raise ValueError("Checkpoint and development baseline differ.")
        self.tolerance = evaluation.probability_sum_absolute_tolerance
        self.device = device
        self.min_std = pipeline.config.min_foreground_std
        self.models = {}
        self.examples = {}
        self.lock = Lock()
        descriptions = []
        for name, (run, model, _) in frozen.items():
            if model.input_kind != run.input_kind or model.training or any(p.requires_grad for p in model.parameters()):
                raise ValueError("Expected a matching frozen evaluation model.")
            self.models[name] = model.to(device)
            descriptions.append(Architecture(
                id=name, input_kind=run.input_kind, margin_percent=run.margin_percent,
                pooling=model.pooling_kind, parameters=sum(p.numel() for p in model.parameters()),
                epoch=run.spec.final_duration.epochs,
            ))
        self.catalog = Catalog(device=device, class_order=CLASS_ORDER, models=descriptions)
        self.margins = {model.id: model.margin_percent for model in descriptions}
        self.example_info = []
        for label, (_, sample) in development_examples(pipeline).items():
            key = label.replace(" ", "-")
            self.examples[key] = prepare(sample.image, sample.mask, self.min_std, development=True)
            height, width = sample.image.shape
            self.example_info.append(Example(id=key, label=label, height=height, width=width))

    def resolve(self, source: ExampleInput | Upload) -> Slice:
        if isinstance(source, ExampleInput):
            return self.examples[source.example]
        return uploaded(source, self.min_std)

    @torch.inference_mode()
    def _predict(self, name, pixels, box, development) -> Prediction:
        tensor = torch.from_numpy(pixels).to(self.device)
        start = perf_counter()
        logits = self.models[name](tensor)
        if logits.shape != (1, len(CLASS_ORDER)) or not torch.isfinite(logits).all():
            raise RuntimeError("Invalid model output.")
        scores = logits.softmax(dim=1)[0].cpu().numpy()
        elapsed = (perf_counter() - start) * 1000
        if not np.isfinite(scores).all() or abs(float(scores.sum()) - 1) > self.tolerance:
            raise RuntimeError("Invalid probability distribution.")
        return Prediction(
            model=name, predicted_class=CLASS_ORDER[int(scores.argmax())],
            probabilities=dict(zip(CLASS_ORDER, scores.tolist(), strict=True)),
            input_shape=pixels.shape, roi_xywh=box, inference_ms=elapsed,
            source_kind="development" if development else "converted_upload",
        )

    def predict(self, names, source) -> list[Prediction]:
        sample = self.resolve(source)
        # Validate every requested crop before starting a multi-model comparison.
        inputs = {name: sample.model_input(self.margins[name]) for name in names}
        # Grad-CAM temporarily installs a module hook. Keep all forwards isolated.
        with self.lock:
            return [self._predict(name, *inputs[name], sample.development) for name in names]

    def explain(self, request: Explain) -> Heatmap:
        sample = self.resolve(request.source)
        name = request.model
        pixels, box = sample.model_input(self.margins[name])
        with self.lock:
            prediction = self._predict(name, pixels, box, sample.development)
            target = request.target or prediction.predicted_class
            index = CLASS_ORDER.index(target)
            tensor = torch.from_numpy(pixels).to(self.device)
            _, maps = grad_cam(self.models[name], tensor, index)
        heat = maps[index]
        if not np.isfinite(heat).all() or heat.max() <= 0:
            raise HTTPException(422, "No finite positive Grad-CAM signal for this class.")
        png = png_base64(np.rint(255 * (heat / heat.max())).astype(np.uint8))
        return Heatmap(prediction=prediction, target=target, heatmap_png_base64=png)

    def occlude(self, request: Occlude) -> OcclusionResult:
        sample = self.resolve(request.source)
        mask = sample.require_mask()
        control = matched_control(mask, sample.foreground)
        if control is None:
            raise HTTPException(422, "No disjoint, equal-area control fits in the foreground.")
        images = zero_occlusion(sample.image[None], mask, control)
        with self.lock:
            results = {
                key: self._predict(request.model, pixels, None, sample.development)
                for key, pixels in zip(CONDITIONS, images, strict=True)
            }
        box = tight_tumor_box(control)
        return OcclusionResult(
            **results, control_mask_png_base64=png_base64(control.astype(np.uint8) * 255),
            control_xywh=(box.left, box.top, box.shape[1], box.shape[0]),
            pixels_per_mask=int(mask.sum()),
        )
