"""Public JSON contracts. Never serialize research records or internal file paths."""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

ModelId = Literal["A1", "A2", "B1", "B2"]
Label = Literal["meningioma", "glioma", "pituitary tumor"]
Device = Literal["cpu", "cuda"]
Score = Annotated[float, Field(ge=0, le=1, allow_inf_nan=False)]
EncodedImage = Annotated[str, Field(min_length=1, max_length=1_398_104)]


class StrictInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class ExampleInput(StrictInput):
    example: Literal["meningioma", "glioma", "pituitary-tumor"]


class Upload(StrictInput):
    """Base64 file bytes, without a data URL prefix. Grayscale PNG or JPEG only."""

    image_base64: EncodedImage
    mask_base64: EncodedImage | None = Field(
        default=None, description="Aligned binary PNG with zero background and foreground 1 or 255."
    )


class Preview(BaseModel):
    width: int
    height: int
    image_png_base64: str
    mask_png_base64: str | None
    fill: int
    roi_xywh: tuple[int, int, int, int] | None


class Predict(StrictInput):
    model: ModelId
    source: ExampleInput | Upload


class Compare(StrictInput):
    models: list[ModelId] = Field(min_length=2, max_length=4)
    source: ExampleInput | Upload

    @field_validator("models")
    @classmethod
    def unique(cls, models):
        if len(set(models)) != len(models):
            raise ValueError("Choose distinct models.")
        return models


class Explain(Predict):
    target: Label | None = Field(default=None, description="Defaults to the predicted class.")


class Occlude(StrictInput):
    model: Literal["A1", "A2"]
    source: ExampleInput | Upload


class ApiError(BaseModel):
    detail: str


class Health(BaseModel):
    status: Literal["ok"] = "ok"
    inference_available: bool


class Architecture(BaseModel):
    id: ModelId
    input_kind: Literal["whole", "roi"]
    margin_percent: int | None
    pooling: Literal["aap", "spp"]
    parameters: int
    epoch: int


class Catalog(BaseModel):
    device: Device
    class_order: tuple[Label, ...]
    models: list[Architecture]
    tumor_presence_detection: Literal[False] = False
    notice: str = "Research prototype — not for clinical diagnosis."


class Example(BaseModel):
    id: str
    label: Label
    height: int
    width: int
    has_mask: bool = True
    partition: Literal["development"] = "development"


class Prediction(BaseModel):
    model: ModelId
    predicted_class: Label
    probabilities: dict[Label, Score]
    input_shape: tuple[int, int, int]
    roi_xywh: tuple[int, int, int, int] | None
    inference_ms: float = Field(ge=0, allow_inf_nan=False)
    source_kind: Literal["development", "converted_upload"]


class Heatmap(BaseModel):
    prediction: Prediction
    target: Label
    heatmap_png_base64: str
    notice: str = "Relative Grad-CAM intensity in input coordinates. Attribution alone cannot prove causal reliance."


class OcclusionResult(BaseModel):
    original: Prediction
    tumor_occluded: Prediction
    matched_control: Prediction
    control_mask_png_base64: str
    control_xywh: tuple[int, int, int, int]
    pixels_per_mask: int
