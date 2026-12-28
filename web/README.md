# The Tumor Paradox web platform

Web Phase 3 adds the scroll-driven 3D homepage. Open [Home](http://127.0.0.1:5173/) and scroll down to separate the brain into seven illustrative sections, hide the simulated tumor and explore the study design. Scroll up to reverse the sequence. The pause button stops automatic motion while leaving scrolling available. The MRI Lab and Experiments links currently open introductions. Live predictions and uploads are unavailable.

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

## Optional local MRI examples

The homepage works without the dataset or checkpoints. To display the three MRI examples locally, run this from the repository root with the approved development dataset and existing Python environment.

```bash
.venv/bin/python -B -m web.prepare_examples
```

The script uses the project's preprocessing pipeline to verify the development partition before reading any examples. It renders one slice per class from [Jun Cheng's Brain Tumor Dataset](https://figshare.com/articles/dataset/brain_tumor_dataset/1512427) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). Each 384-pixel figure uses an individual intensity window from zero to the 99.9th percentile and shows the expert mask outline in coral. These are display examples with no model outputs.

The files in `frontend/src/examples.local/` are ignored by Git and imported only in Vite development mode. Keep the development server on loopback. Never place these files under `public/` or share the development server. Production builds show the class names without scans.

## Illustration sources

The [Brain Explorer atlas](https://github.com/StarKnightt/brain-explorer/blob/master/THIRD_PARTY_NOTICES.md) derives from [OpenNeuro ds006128, version 1.0.11](https://doi.org/10.18112/openneuro.ds006128.v1.0.11) under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The source GLB matched its [published provenance](https://github.com/StarKnightt/brain-explorer/blob/master/public/models/brain-atlas.provenance.json) with SHA-256 `ce761741d866e32d7a5b7638f4cacd5ec03e2b582e72c8218aba483ac28125e8`.

The local adaptation in `frontend/public/anatomy.glb` combines the cortical regions, retains the cerebellum and brainstem, simplifies the surfaces and uses quantization and Meshopt compression. The seven cross-sections in `sections.webp` use the mesh contours and synthetic shading. The tumor, filaments and occlusion are illustrative. No study slices are used to reconstruct a volume.

## Verification

Run the following from the repository root. The browser suite builds the production bundle, starts a temporary preview on port 5182 and uses the installed Google Chrome browser. It checks navigation, focus, responsive layout, WebGL rendering, pause, scroll reversal, static fallbacks and the exclusion of local examples. Only the development server proxies the API.

```bash
.venv/bin/python -m unittest discover -s web/backend/test -v
cd web/frontend
npm test
```

## Design and extension points

- `src/styles/theme.css` defines the palette, typography, focus treatment and reusable actions. Manrope and Inter are bundled locally. Reserve coral for the tumor region and cyan for interactions.
- `src/components/Header.tsx` contains site navigation. `src/navigation.ts` defines the routes and introductory content. Replace each section with its dedicated page as the corresponding functionality becomes available.
- `src/pages/Home.tsx` contains the narrative and counters. `src/components/BrainStage.tsx` connects chapter positions to the lazy-loaded React Three Fiber scene in `src/scenes/`. Reduced motion, unavailable WebGL 2 or a rendering failure select the static illustration in `public/brain.webp`.
- Use the existing scientific modules for inference when enabled. Keep the model archive, split manifests, patient records and raw outputs outside the frontend, including its public directory. The approved classifiers only distinguish three tumor types.
- The [study overview](../README.md) provides the published aggregate results and dataset attribution. The local Phase 6 report records the full campaign despite the earlier milestone in the project progress log.
