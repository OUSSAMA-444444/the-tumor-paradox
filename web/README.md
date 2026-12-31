# The Tumor Paradox web platform

[Vercel setup and private CPU service](DEPLOYMENT.md) · The public build runs five trained classifiers in the visitor’s browser. Images and masks stay on the device.

[Results](http://127.0.0.1:5173/results) compares the four models and [About](http://127.0.0.1:5173/about) introduces the ENSA Tétouan team. Both pages work with the frontend alone. [Experiments](http://127.0.0.1:5173/experiments) connects to the local FastAPI service. The [model explorer](http://127.0.0.1:5173/models) displays checkpoint status in development. [MRI Lab](http://127.0.0.1:5173/mri-lab) lets you inspect a development slice before carrying it into Experiments.

Research prototype — not for clinical diagnosis. The models score three known tumor types on one slice. They cannot determine whether a tumor is present. Scores are uncalibrated. All three development examples were included in final training and provide no independent evidence of performance.

## Explore the results

In **Classification**, switch between independent testing and pooled out-of-fold predictions. Choose patients or slices, then select a metric and a model. The confusion matrix shows actual classes in rows. Hover over or focus a cell for its count and row percentage. The patient Macro F1 chart includes the reported 95% intervals. The paired comparisons use the report's estimates before rounding.

**Grad-CAM** and **Occlusion** describe the final models on patients used to fit them. They use a separate analysis from development cross-validation. Filter attribution by tumor class or compare masking conditions for either whole-slice model.

The frontend reads only the aggregate snapshot in `frontend/src/results/aggregates.json`. The earlier `docs/PROJECT_STATE.md` entry says training had yet to start. The later `docs/analytics/phase_6/report.md` records 34 completed training runs and independent evaluation of four frozen models. The snapshot uses that report and the two development summaries identified in `reports/final_report/evidence_inventory.md`.

To verify the snapshot locally, run `.venv/bin/python -B -m web.prepare_results --check` from the repository root. The script checks source hashes and recomputes accuracy and Macro F1 for all 16 matrices. It expects the local report and the two `phase7-results.json` files in `attribution-development/` and `occlusion-development/` under `~/tumor-paradox-phase7`. Pass `--directory PATH` for a different parent directory. Omitting `--check` writes the web snapshot. These inputs are unnecessary for serving or building the interface.

## Run an experiment in the browser

Open **Experiments** in the Vercel build or [preview it locally](DEPLOYMENT.md#local-rehearsal). Look for **On device · ONNX**. **Try the guided demo** runs the annotated meningioma example, then shows how to hide the tumor and compare it with a matched control. To choose a different example or model, open the regular workspace. Choose a class score and **Grad-CAM** to inspect attribution. The recorded experiment remains available separately under `/experiments/recorded`.

Choose **Upload** to use your own de-identified grayscale PNG or JPEG. The app rejects unreadable files and images with fewer than eight nonzero gray levels. These checks assess file compatibility. Before running a prediction, confirm that the upload is a de-identified brain MRI slice. A1 and A2 work with the image alone. Add an aligned expert mask to enable B1, B2, the fine-tuned MobileNetV3-Small (MNV3) and the masking experiment. Replacing the slice clears its confirmation and predictions.

Use a single non-interlaced 8-bit or 16-bit grayscale PNG or an 8-bit grayscale JPEG. Each side must be 9–512 pixels and each file at most 1 MiB. Remove EXIF metadata, transparency and animation. A mask must be a nonempty grayscale PNG of matching dimensions with values 0 and 1 or 0 and 255. One-bit masks are supported. Verify alignment yourself. Prefer lossless PNG because JPEG compression and decoder differences can change scores.

The browser loads the selected weights on demand and processes the original pixels. A1–B2 use foreground standardization and keep the native pixel grid. MNV3 uses the [fine-tuning preprocessing](../fine_tuning/README.md), including percentile windowing, an expert crop resized to 128 × 128 and ImageNet normalization. For a rectangular upload too narrow to fit the square crop, the browser clips each dimension to the slice. The **Results** page reports MNV3 on its own 35-patient test split. These research scores cannot establish whether a tumor exists or guide diagnosis.

The three downloadable pairs in `frontend/public/samples/` come from [Jun Cheng's Brain Tumor Dataset](https://figshare.com/articles/dataset/brain_tumor_dataset/1512427) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). They are training examples. The native 16-bit grayscale PNGs and one-bit masks contain only pixels. To reproduce these files and `frontend/src/experiments/samples.json` locally, run `.venv/bin/python -B -m web.export_samples` from the repository root. This verifies the development baseline, reuses the fixed selection in `web/examples.py` and checks that PNG encoding preserves every value. No export step is needed on Vercel.

## Run a local experiment with FastAPI

1. Start both services below. Prepare the three local previews if needed. Select an example or open **Upload** and drop or browse for a compatible de-identified file. The browser sends the file to the local API for validation and a display preview. Replacing or removing an input clears previous results.
2. Choose one or more models. B1 and B2 require an expert mask. Use **Add expert mask** for an uploaded slice. The preview checks binary values and dimensions. You must confirm that the annotation actually corresponds to the slice.
3. Click **Run Prediction** or compare the selected models. Select an individual prediction in the comparison list to inspect its scores, input and forward time. The examples include their known dataset label alongside the image.
4. Choose a class bar and **Grad-CAM** to inspect attribution for that class on the original input. ROI models show their exact crop. The color scale is relative to each map. A highlighted region alone cannot prove that it caused the prediction.
5. With A1 or A2 and an expert mask, choose **Hide tumor**. Drag the divider or use its arrow keys. Select **Control** to inspect the matched perturbation. Choose a class score to compare it across all three conditions. Changes are measured in percentage points against the original score. A single response to masking cannot establish general reliance on the tumor.

The [separate tumor-presence proposal](TUMOR_PRESENCE_PROPOSAL.md) outlines the data and validation needed for a future detector. No presence model is enabled.

## Explore a slice

1. In MRI Lab, choose a thumbnail or tumor category. The class is the dataset label. When local slices are absent, the viewer uses a labeled atlas illustration with a simulated mask.
2. Select a visualization. Toggle the filled mask and contour independently and adjust their opacity. The tumor-only view removes the surrounding image. The ROI view retains a rectangular region with surrounding tissue. The hidden view replaces the region inside the mask with the foreground mean for the development examples.
3. Use Compare to drag a divider between the original and the selected view. The divider starts over the region of interest. For ROI comparison, the crop is placed back at its original coordinates to keep the two sides aligned.
4. Zoom using the toolbar or focus the image and press + or −. Drag or use the arrow keys to pan when zoomed. Reset restores the initial scale and divider. Fullscreen keeps these controls visible.
5. Choose **Explore models** to carry the slice into the architecture diagram. Switch between A1, A2, B1 and B2 and select any of the nine stages. The dimensions update for the selected image and crop. Feature maps are illustrations. Softmax is shown as a postprocessing step after the three logits.

The architecture follows [the model implementation](../src/models.py). The local Phase 6 report records a final margin of 20% per side for B1 and B2. The preprocessing configuration still lists all three candidate margins. The viewer obtains each development crop from the existing [preprocessing pipeline](../src/data/pipeline.py).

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

### Checkpoint configuration

Use the project's existing scientific environment in addition to the HTTP dependencies in `backend/requirements.txt`. The local verification used Python 3.12, PyTorch 2.15.0+cpu, NumPy 2.5.5, SciPy 1.18.1, h5py 3.16.0 and Pillow 13.0.0.

- `TUMOR_CHECKPOINTS` defaults to `~/tumor-paradox-phase7/recovered-final-checkpoints.zip`. Set it before starting Uvicorn to use another local path. Only the reviewed original export and verified recovery archive are accepted.
- `TUMOR_DEVICE` defaults to `cpu`. Set it to `cuda` only on a configured CUDA host. An unavailable device disables inference.
- At startup the [existing loader](../scripts/evaluate_phase7.py) verifies the archive, selected weights, final training provenance, configurations, implementation and authoritative manifests. The [development pipeline](../src/data/pipeline.py) verifies development data before reading the three allowed slices. The service never opens held-out MRI files.
- One worker keeps four evaluation models and the three prepared examples in memory. If startup verification fails, the service remains live, `inference_available` is false and inference routes return 503. Correct the local configuration and restart. The API has no authentication. Keep both servers on loopback.

### Local inference API

Try a comparison in a terminal while the API is running.

```bash
curl -fsS http://127.0.0.1:8000/api/compare \
  -H 'Content-Type: application/json' \
  -d '{"models":["A1","A2","B1","B2"],"source":{"example":"glioma"}}'
```

| Endpoint | Request | Response |
| --- | --- | --- |
| GET `/api/health` | None | Service liveness and inference readiness |
| GET `/api/models` | None | Device, class order, model IDs, input types, ROI margins, pooling, epoch and parameter counts |
| GET `/api/examples` | None | Public example IDs, labels, native dimensions, partition and mask availability |
| POST `/api/preview` | Upload fields at the JSON root | Validated display PNG, dimensions, optional binary mask PNG, ROI bounds and foreground fill intensity. No model runs |
| POST `/api/predict` | `model` and `source` | Predicted class, probabilities, input shape, ROI coordinates, source kind and forward time in milliseconds |
| POST `/api/compare` | Two to four distinct IDs in `models` and one `source` | Predictions in request order. Missing ROI annotations invalidate the whole request |
| POST `/api/gradcam` | `model`, `source` and optional class name in `target` | Prediction and relative 8-bit grayscale PNG in base64. The target defaults to the predicted class. Use the ROI offset to align cropped maps |
| POST `/api/occlusion` | A1 or A2 in `model` and a masked `source` | Original, tumor-hidden and control scores, control mask PNG in base64, its bounds and equal mask area |

Send JSON with one source. Use `{"example":"meningioma"}`, `{"example":"glioma"}` or `{"example":"pituitary-tumor"}` for approved images. The API uses original verified pixels, separately from the viewer previews. Alternatively, supply `image_base64` and an optional `mask_base64` inside `source`. Encode complete file bytes without a data URL prefix. Keep identifying information out of images, metadata, URLs and requests.

Uploads stay in memory. Requests are limited to 3 MiB, each decoded file to 1 MiB and each side to 9–512 pixels. Use a single grayscale PNG or JPEG without transparency or orientation changes. The aligned PNG mask must use 0 and 1 or 0 and 255. B1, B2 and occlusion require a nonempty mask. The endpoint rejects arbitrary MATLAB files. The dataset loader relies on verified manifest identities and MATLAB storage order. Converted images can change intensities and have no established equivalence to the training distribution.

The service standardizes nonzero foreground before cropping and preserves native resolution. Shapes use channel, height, width order. ROI coordinates use zero-based left, top, width, height. Softmax follows the loader order of meningioma, glioma and pituitary tumor. The control translates the tumor mask onto disjoint foreground and fills each occlusion with zero after normalization. Grad-CAM highlights associations and cannot prove causal reliance.

HTTP 413 indicates an oversized request or file, 415 an unsupported encoding or format, 422 a validation failure or an unavailable explanation or control, and 503 an unavailable runtime.

## Optional local MRI examples

The homepage works without the dataset or checkpoints. To display the three MRI examples locally, run this from the repository root with the approved development dataset and existing Python environment.

```bash
.venv/bin/python -B -m web.prepare_examples
```

The script uses the project's preprocessing pipeline to verify the development partition before reading any examples. It renders one slice per class from [Jun Cheng's Brain Tumor Dataset](https://figshare.com/articles/dataset/brain_tumor_dataset/1512427) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). Each 384-pixel figure uses an individual intensity window from zero to the 99.9th percentile and shows the expert mask outline in coral. These are display examples with no model outputs.

Run the command again if only the Phase 3 thumbnails exist. The viewer reads `slices.json`, which contains native-size 8-bit display images, mask and contour geometry, crop bounds, foreground fill values, mask areas and class labels. The file excludes patient IDs, source paths and model inputs. The files in `frontend/src/examples.local/` are ignored by Git and imported only in Vite development mode. Keep the development server on loopback. Never place these files under `public/` or share the development server. Production builds use only the atlas illustration in MRI Lab and Models.

## Illustration sources

The [Brain Explorer atlas](https://github.com/StarKnightt/brain-explorer/blob/master/THIRD_PARTY_NOTICES.md) derives from [OpenNeuro ds006128, version 1.0.11](https://doi.org/10.18112/openneuro.ds006128.v1.0.11) under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The source GLB matched its [published provenance](https://github.com/StarKnightt/brain-explorer/blob/master/public/models/brain-atlas.provenance.json) with SHA-256 `ce761741d866e32d7a5b7638f4cacd5ec03e2b582e72c8218aba483ac28125e8`.

The local adaptation in `frontend/public/anatomy.glb` combines the cortical regions, retains the cerebellum and brainstem, simplifies the surfaces and uses quantization and Meshopt compression. The seven cross-sections in `sections.webp` use the mesh contours and synthetic shading. The tumor, filaments and occlusion are illustrative. No study slices are used to reconstruct a volume.

## Verification

Run the following from the repository root. The browser suite builds the production bundle, starts a temporary preview on port 5182 and uses the installed Google Chrome browser. It checks navigation, focus, responsive layout, WebGL rendering, pause, scroll reversal, static fallbacks, viewer controls, model dimensions and the exclusion of local examples. Both Vite development and preview servers proxy the local API. Only the development server includes the approved MRI previews. The optional integration tests exercise real predictions and explanations on those examples and validate synthetic uploads in memory.

```bash
.venv/bin/python -m unittest discover -s web/backend/test -v
# Include local verification of all four checkpoints and the three development examples.
TUMOR_TEST_LOCAL=1 .venv/bin/python -B -m unittest discover -s web/backend/test -v
cd web/frontend
npm test -- --workers=1
# With Vite on port 5173, the verified API running and local examples prepared.
TUMOR_TEST_LOCAL=1 npm test -- --workers=1
```

## Design and extension points

- `src/styles/theme.css` defines the palette, typography, focus treatment and reusable actions. Manrope and Inter are bundled locally. Reserve coral for the tumor region and cyan for interactions.
- `src/components/Header.tsx` contains site navigation. `src/navigation.ts` defines the section paths and titles, and `src/main.tsx` loads the corresponding pages.
- `src/pages/Home.tsx` contains the narrative and counters. `src/components/BrainStage.tsx` connects chapter positions to the lazy-loaded React Three Fiber scene in `src/scenes/`. Reduced motion, unavailable WebGL 2 or a rendering failure select the static illustration in `public/brain.webp`.
- `backend/app/inference.py` reuses the project loader, ROI and normalization functions, Grad-CAM and matched occlusion code. Keep the model archive, split manifests, patient records and raw outputs outside the frontend, including its public directory.
- The [study overview](../README.md) provides the published aggregate results and dataset attribution. The local Phase 6 report records the full campaign despite the earlier milestone in the project progress log.
