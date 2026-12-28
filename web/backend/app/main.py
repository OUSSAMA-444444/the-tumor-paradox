"""Public HTTP boundary. Startup must work without the research dataset."""

from typing import Literal

from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI(
    title="The Tumor Paradox",
    version="0.1.0",
    description="Research prototype — not for clinical diagnosis.",
    docs_url=None,
    redoc_url=None,
    openapi_url="/api/openapi.json",
)


class Health(BaseModel):
    status: Literal["ok"]
    inference_available: bool


@app.get("/api/health")
def health() -> Health:
    """Report service liveness separately from model availability."""
    return Health(status="ok", inference_available=False)
