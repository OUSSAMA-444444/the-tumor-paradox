from unittest import IsolatedAsyncioTestCase

import httpx

from web.backend.app.main import app


class ApiTest(IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.client = httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"
        )
        self.addAsyncCleanup(self.client.aclose)

    async def test_api_is_live_without_inference(self):
        response = await self.client.get("/api/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok", "inference_available": False})
        self.assertEqual((await self.client.post("/api/predict")).status_code, 404)

    async def test_openapi_declares_health(self):
        schema = (await self.client.get("/api/openapi.json")).json()
        self.assertIn("get", schema["paths"]["/api/health"])
