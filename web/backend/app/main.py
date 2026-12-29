"""Loopback-only API for the local research prototype."""

from contextlib import asynccontextmanager
import logging
import os
from pathlib import Path

from fastapi import APIRouter, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.datastructures import Headers, MutableHeaders
import torch

from .images import preview
from .inference import Runtime
from .schemas import (
    ApiError, Catalog, Compare, Example, Explain, Health, Heatmap, Occlude, OcclusionResult,
    Predict, Prediction, Preview, Upload,
)

DEFAULT_ARCHIVE = Path.home() / "tumor-paradox-phase7" / "recovered-final-checkpoints.zip"
MAX_BODY = 3 * 1024 * 1024
log = logging.getLogger("uvicorn.error")


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.runtime = None
    archive = Path(os.getenv("TUMOR_CHECKPOINTS", str(DEFAULT_ARCHIVE))).expanduser()
    device = os.getenv("TUMOR_DEVICE", "cpu")
    try:
        if device == "cpu":
            torch.set_num_threads(min(torch.get_num_threads(), 4))
        app.state.runtime = Runtime(archive, device)
    except Exception as error:
        # Paths and original loader errors can contain private record identifiers.
        log.warning("Inference disabled. Check archive, configuration, device and development baseline (%s).",
                    type(error).__name__)
    yield
    app.state.runtime = None


app = FastAPI(
    title="The Tumor Paradox", version="0.2.0", lifespan=lifespan,
    description="Research prototype — not for clinical diagnosis. Three-class slice scores only. "
                "Development examples were used in training. Converted uploads may shift intensities.",
    docs_url=None, redoc_url=None, openapi_url="/api/openapi.json",
)
app.state.runtime = None


class LocalRequests:
    """Reject oversized streaming requests before JSON decoding, without spooling."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        if scope["method"] == "POST":
            content_type = Headers(scope=scope).get("content-type", "")
            if content_type.split(";")[0].strip().lower() != "application/json":
                error = JSONResponse({"detail": "Use application/json."}, status_code=415)
                return await error(scope, receive, send)

        remaining = MAX_BODY

        async def limited():
            nonlocal remaining
            message = await receive()
            remaining -= len(message.get("body", b""))
            if remaining < 0:
                raise HTTPException(413, "Request exceeds 3 MiB.")
            return message

        async def no_store(message):
            if message["type"] == "http.response.start":
                MutableHeaders(scope=message)["Cache-Control"] = "no-store"
            await send(message)

        await self.app(scope, limited, no_store)


app.add_middleware(LocalRequests)


@app.exception_handler(RequestValidationError)
async def invalid_payload(request: Request, error: RequestValidationError):
    # FastAPI's default validation payload can echo the uploaded image.
    fields = {issue["loc"][1] for issue in error.errors() if len(issue["loc"]) > 1}
    if "model" in fields or "models" in fields:
        detail = ("Occlusion requires A1 or A2." if request.url.path == "/api/occlusion"
                  else "Choose a valid model. Comparisons require two to four distinct models.")
    elif "source" in fields:
        detail = "Supply one known example or a base64 image with an optional mask."
    else:
        detail = "Invalid request. Check the schema at /api/openapi.json."
    return JSONResponse(status_code=422, content={"detail": detail})


def runtime() -> Runtime:
    if app.state.runtime is None:
        raise HTTPException(503, "Inference is unavailable. Check the verified archive, device and development data.")
    return app.state.runtime


@app.get("/api/health")
def health() -> Health:
    """Report service liveness separately from model availability."""
    return Health(inference_available=app.state.runtime is not None)


inference = APIRouter(prefix="/api", responses={
    503: {"model": ApiError, "description": "Local inference unavailable"},
})
uploads = APIRouter(responses={
    400: {"model": ApiError, "description": "Unreadable request body"},
    413: {"model": ApiError, "description": "Request or image too large"},
    415: {"model": ApiError, "description": "Unsupported format"},
    422: {"model": ApiError, "description": "Invalid input or unavailable explanation or control"},
})


@inference.get("/models")
def models() -> Catalog:
    """Verified configurations and output order. No tumor-presence detector is available."""
    return runtime().catalog


@inference.get("/examples")
def examples() -> list[Example]:
    """List the three local development examples, excluding all private identifiers."""
    return runtime().example_info


@uploads.post("/preview")
def upload_preview(body: Upload) -> Preview:
    """Validate an upload and return native display PNGs without running a model."""
    engine = runtime()
    return preview(body, engine.min_std, engine.margins["B1"])


@uploads.post("/predict")
def predict(body: Predict) -> Prediction:
    """Classify one native slice. B models require a mask to obtain a 20% margin ROI."""
    return runtime().predict([body.model], body.source)[0]


@uploads.post("/compare")
def compare(body: Compare) -> list[Prediction]:
    """Classify the same slice with two to four distinct models, in request order."""
    return runtime().predict(body.models, body.source)


@uploads.post("/gradcam")
def explain(body: Explain) -> Heatmap:
    """Return an 8-bit relative heatmap at the model input size, including ROI offsets."""
    return runtime().explain(body)


@uploads.post("/occlusion")
def occlusion(body: Occlude) -> OcclusionResult:
    """Compare original, tumor occlusion and matched control with a whole-image model."""
    return runtime().occlude(body)


inference.include_router(uploads)
app.include_router(inference)
