# The Tumor Paradox web platform

Phase 2 provides six navigable routes, a responsive layout, a static illustration and an API health check. The MRI viewer, WebGL scene, interactive charts and inference endpoints belong to later phases. The application currently accepts no uploads and needs no dataset or checkpoints.

## Local development

Run these commands from the repository root in separate terminals. The Python service uses the existing project environment. The frontend uses Node 22.22.1 and locally installed npm packages. Use npm 10.5.1 or later to meet the declared engine requirement of the camera-controls dependency. The Phase 2 build and tests also passed with npm 9.2.0.

```bash
uv pip install --python .venv/bin/python -r web/backend/requirements.txt
.venv/bin/python -m uvicorn web.backend.app.main:app --host 127.0.0.1 --port 8000 --no-access-log
```

```bash
cd web/frontend
npm ci
npm run dev -- --port 5173 --strictPort
```

Open [the frontend](http://127.0.0.1:5173/). Vite proxies requests under `/api` to the local FastAPI service. [Health](http://127.0.0.1:5173/api/health) reports service liveness independently of inference availability. The [OpenAPI schema](http://127.0.0.1:5173/api/openapi.json) describes the available endpoints.

## Verification

Run the following from the repository root. The browser suite builds the production bundle, starts a temporary preview on port 5182 and uses the installed Google Chrome browser. It exercises navigation, focus, layout, reduced motion and error recovery. Only the development server proxies the API.

```bash
.venv/bin/python -m unittest discover -s web/backend/test -v
cd web/frontend
npm test
```

## Design and extension points

- `src/styles/theme.css` defines the palette, typography, focus treatment and reusable actions. Manrope and Inter are bundled locally. Reserve coral for the tumor region and cyan for interactions.
- `src/components/Header.tsx` contains site navigation. `src/navigation.ts` defines the routes and introductory content. Replace each section with its dedicated page as the corresponding functionality becomes available.
- `src/pages/Home.tsx` presents the original synthetic illustration in `public/brain.webp`. It is a static fallback for the future 3D scene. It contains no patient imagery.
- Use the existing scientific modules for inference when enabled. Keep the model archive, split manifests, patient records and raw outputs outside the frontend, including its public directory. The approved classifiers only distinguish three tumor types.
- The [study overview](../README.md) provides the published aggregate results and dataset attribution. The local Phase 6 report records the full campaign despite the earlier milestone in the project progress log.
