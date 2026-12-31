import base64
from io import BytesIO
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import IsolatedAsyncioTestCase, skipUnless
from unittest.mock import patch

import httpx
import numpy as np
from PIL import Image

from web.backend.app.images import png_base64
from web.backend.app.main import MAX_BODY, app, lifespan


def file_bytes(array, fmt="PNG"):
    stream = BytesIO()
    Image.fromarray(array).save(stream, format=fmt)
    return base64.b64encode(stream.getvalue()).decode("ascii")


def pixels(encoded):
    with Image.open(BytesIO(base64.b64decode(encoded))) as image:
        return np.asarray(image)


class Client(IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.client = httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"
        )
        self.addAsyncCleanup(self.client.aclose)

    async def request(self, path, body, status=200):
        result = await self.client.post("/api/" + path, json=body)
        self.assertEqual(result.status_code, status, result.text[:150])
        self.assertEqual(result.headers["cache-control"], "no-store")
        return result.json()


class ApiTest(Client):
    async def test_api_is_live_without_inference(self):
        response = await self.client.get("/api/health")
        self.assertEqual(response.json(), {"status": "ok", "inference_available": False})
        self.assertEqual((await self.client.get("/api/models")).status_code, 503)
        await self.request("predict", {"model": "A1", "source": {"example": "glioma"}}, 503)

    async def test_invalid_archive_never_enables_inference(self):
        with TemporaryDirectory() as temp:
            invalid = Path(temp) / "untrusted.zip"
            invalid.write_bytes(b"not a checkpoint")
            with patch.dict(os.environ, TUMOR_CHECKPOINTS=str(invalid)):
                async with lifespan(app):
                    self.assertFalse((await self.client.get("/api/health")).json()["inference_available"])
                    self.assertEqual((await self.client.get("/api/examples")).status_code, 503)

    async def test_openapi(self):
        schema = (await self.client.get("/api/openapi.json")).json()
        for route in ("health", "models", "examples"):
            self.assertIn("get", schema["paths"]["/api/" + route])
        for route in ("preview", "predict", "compare", "gradcam", "occlusion"):
            post = schema["paths"]["/api/" + route]["post"]
            self.assertIn("requestBody", post)
            self.assertTrue({"200", "413", "415", "422", "503"} <= post["responses"].keys())

    async def test_validation_never_echoes_images_or_identifiers(self):
        source = {"image_base64": "private-pixels", "patient_id": "secret"}
        problem = await self.request("predict", {"source": source, "model": "A1"}, 422)
        self.assertNotIn("private-pixels", str(problem))
        self.assertNotIn("secret", str(problem))
        await self.request("predict", {"model": "X", "source": {"example": "glioma"}}, 422)
        await self.request("predict", {"model": "A1", "source": {"example": "../file"}}, 422)
        await self.request("compare", {"models": ["A2", "A2"], "source": {"example": "glioma"}}, 422)
        await self.request("occlusion", {"model": "B1", "source": {"example": "glioma"}}, 422)

    async def test_stream_body_limit_and_media_type(self):
        async def chunks():
            yield b"x" * MAX_BODY
            yield b"x"
        response = await self.client.post("/api/predict", content=chunks(), headers={"content-type": "application/json"})
        self.assertEqual(response.status_code, 413)
        response = await self.client.post("/api/predict", content=b"pixels")
        self.assertEqual(response.status_code, 415)


@skipUnless(os.getenv("TUMOR_TEST_LOCAL") == "1", "Opt in with the verified local archive and development data")
class LocalIntegration(Client):
    async def test_local_contracts(self):
        async with lifespan(app):
            self.assertTrue((await self.client.get("/api/health")).json()["inference_available"])
            catalog = (await self.client.get("/api/models")).json()
            labels = ["meningioma", "glioma", "pituitary tumor"]
            self.assertEqual(catalog["class_order"], labels)
            self.assertEqual([m["parameters"] for m in catalog["models"]], [294099, 295635] * 2)
            self.assertEqual([m["margin_percent"] for m in catalog["models"]], [None, None, 20, 20])
            self.assertFalse(catalog["tumor_presence_detection"])
            examples = (await self.client.get("/api/examples")).json()
            self.assertEqual([e["label"] for e in examples], labels)
            order = ["B2", "A2", "A1", "B1"]
            for example in examples:
                self.assertEqual(set(example), {"id", "label", "height", "width", "has_mask", "partition"})
                self.assertEqual(example["partition"], "development")
                source = {"example": example["id"]}
                results = await self.request("compare", {"models": order, "source": source})
                self.assertEqual([r["model"] for r in results], order)
                for result in results:
                    scores = result["probabilities"]
                    self.assertEqual(list(scores), labels)
                    self.assertAlmostEqual(sum(scores.values()), 1, delta=1e-6)
                    self.assertEqual(result["predicted_class"], max(scores, key=scores.get))
                    self.assertEqual(result["source_kind"], "development")
                    self.assertEqual(result["roi_xywh"] is None, result["model"].startswith("A"))
                self.assertEqual(results[0]["roi_xywh"], results[-1]["roi_xywh"])
                prediction = await self.request("predict", {"model": "A1", "source": source})
                self.assertEqual(prediction["probabilities"], results[2]["probabilities"])

            source = {"example": "meningioma"}
            for name in order:
                result = await self.request("gradcam", {"model": name, "source": source})
                target = result["prediction"]["predicted_class"]
                self.assertEqual(result["target"], target)
                image = pixels(result["heatmap_png_base64"])
                self.assertEqual(list(image.shape), result["prediction"]["input_shape"][1:])
                self.assertEqual(image.max(), 255)

            for name in ("A1", "A2"):
                result = await self.request("occlusion", {"model": name, "source": source})
                original = await self.request("predict", {"model": name, "source": source})
                self.assertEqual(original["probabilities"], result["original"]["probabilities"])
                control = pixels(result["control_mask_png_base64"]) != 0
                left, top, width, height = result["control_xywh"]
                self.assertEqual(control[top:top+height, left:left+width].sum(), control.sum())
                sample = app.state.runtime.examples["meningioma"]
                self.assertEqual(control.sum(), sample.mask.sum())
                self.assertFalse((sample.mask & control).any())
                self.assertTrue(sample.foreground[control].all())

            await self.check_uploads()

    async def check_uploads(self):
        grid = np.arange(64 * 64, dtype=np.uint16).reshape(64, 64)
        mask = np.zeros_like(grid, dtype=np.uint8)
        mask[10:25, 12:32] = 255
        source = {"image_base64": png_base64(grid)}
        await self.request("predict", {"model": "B2", "source": source}, 422)
        await self.request("occlusion", {"model": "A1", "source": source}, 422)
        await self.request("compare", {"models": ["A1", "B1"], "source": source}, 422)
        good = {**source, "mask_base64": png_base64(mask)}
        display = await self.request("preview", good)
        self.assertEqual(display["roi_xywh"], [8, 7, 28, 21])
        np.testing.assert_array_equal(pixels(display["mask_png_base64"]), mask)
        self.assertEqual(pixels(display["image_png_base64"]).shape, grid.shape)
        self.assertIsNone((await self.request("preview", source))["roi_xywh"])
        await self.request("preview", {**source, "mask_base64": png_base64(mask[:40])}, 422)
        await self.request("preview", {"image_base64": "not-base64"}, 422)
        await self.request("preview", {"example": "glioma"}, 422)
        result = await self.request("predict", {"model": "B1", "source": good})
        self.assertEqual(result["roi_xywh"], [8, 7, 28, 21])
        self.assertEqual(result["input_shape"], [1, 21, 28])
        self.assertEqual(result["source_kind"], "converted_upload")
        jpeg = {"image_base64": file_bytes(grid.astype(np.uint8), "JPEG")}
        await self.request("predict", {"model": "A2", "source": jpeg})
        graphic = {"image_base64": png_base64(np.where(grid % 64 < 32, 100, 180).astype(np.uint8))}
        rejected = await self.request("preview", graphic, 422)
        self.assertIn("too few grayscale levels", rejected["detail"])
        await self.request("predict", {"model": "A1", "source": graphic}, 422)
        for bad in [np.zeros_like(mask), mask[:30], mask // 2, np.eye(64, dtype=np.uint8) * 2]:
            await self.request("predict", {"model": "B1", "source": {**source, "mask_base64": png_base64(bad)}}, 422)
        for bad, status in [
            ("!invalid", 422), (base64.b64encode(b"invalid").decode(), 415),
            (png_base64(grid[:5]), 422), (png_base64(np.zeros_like(grid)), 422),
            (png_base64(np.zeros((513, 64), dtype=np.uint8)), 422),
            (png_base64(np.zeros((64, 64, 3), dtype=np.uint8)), 415),
        ]:
            await self.request("predict", {"model": "A1", "source": {"image_base64": bad}}, status)
