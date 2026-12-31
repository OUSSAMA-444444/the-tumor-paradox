# Vercel with on-device inference

## Vercel settings

Use a revision containing all five `web/frontend/public/models/*.onnx` files, the model manifests in `web/frontend/src/experiments/`, and the npm lockfile. A Git integration can only build files present in the selected remote revision. If importing the repository, configure these settings before starting a deployment.

| Setting | Value |
| --- | --- |
| [Root Directory](https://vercel.com/docs/monorepos) | `web/frontend` |
| Framework preset | Vite |
| [Node.js version](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions) | 22.x |
| Install Command | `npm ci` |
| Build Command | `npm run build:showcase` |
| Output Directory | `dist` |
| Environment variables | None |

[vercel.json](frontend/vercel.json) supplies the commands, security headers and the [Vite SPA rewrite](https://vercel.com/docs/frameworks/frontend/vite#using-vite-to-make-spas) for direct visits and refreshes. Clear conflicting dashboard overrides. Keep files outside the root directory excluded. Never upload the working tree from the repository root or add training checkpoints, dataset manifests, raw MATLAB files, local previews or credentials to Vercel.

Include the six PNGs in `web/frontend/public/samples/` and their integrity hashes in `web/frontend/src/experiments/samples.json`. Only these three [development examples](README.md#run-an-experiment-in-the-browser) and their aligned masks are intended for public download. The showcase build checks each file against its hash and rejects unexpected assets. If the browser cannot verify a pair, visitors can still choose **Upload**.

**Experiments** performs new predictions, comparisons, Grad-CAM and matched occlusion in a dedicated browser worker. It downloads ONNX Runtime Web and selected models from the same origin. All five model files total about 8.5 MB and the WebAssembly runtime is about 14.85 MB before compression. The files are publicly downloadable and count toward hosting bandwidth. The build and worker check the model hashes against the export manifests. The browser sends no image or mask to an inference service. There is no backend URL, API key or Python step in the Vercel build.

Use a current browser with HTTPS or localhost, WebAssembly SIMD, Web Crypto, OffscreenCanvas and DecompressionStream. Sessions close when the visitor leaves the workspace. The recorded development analysis remains available at `/experiments/recorded`. MRI Lab and Models use the illustrated atlas in this build.

### Local rehearsal

From `web/frontend` with the locked dependencies installed, run the following commands separately.

```bash
npm run test:showcase
npm run preview -- --mode showcase --host 127.0.0.1 --port 5183 --strictPort
```

The test builds the showcase, checks model hashes and unexpected assets, and exercises desktop and mobile routes in Chrome. Preview uses the configured response headers and disables the local API proxy. Check [Experiments](http://127.0.0.1:5183/experiments) and reload [MRI Lab](http://127.0.0.1:5183/mri-lab). A local preview cannot verify Vercel routing. After a separately authorized deployment, repeat the checks on the live site. Look for **On device · ONNX**, select a synthetic grayscale PNG, and confirm the network panel shows local asset downloads and no image uploads or API requests.

### Model export and equivalence checks

Re-export only when intentionally rebuilding the public assets. The following commands use the existing scientific environment, verified development baseline and approved archive on the research machine. Run them at the repository root. The exporter overwrites the four ONNX files and the public model manifest. Never copy the checkpoint ZIP into the frontend.

```bash
uv pip install --python .venv/bin/python -r web/requirements-export.txt
.venv/bin/python -B -m web.export_onnx
```

The exporter uses the same verified loader as FastAPI. It preserves dynamic native sizes, group normalization and the overlap of adaptive pooling bins on odd feature maps. For this linear head, each average-pooling bin distributes its coefficient over its pixels. Summing these coefficients per channel and dividing by spatial area gives the spatial mean of the class-logit gradient used by Grad-CAM. The graph then applies ReLU and bilinear interpolation at input resolution. Revisit this derivation if the architecture changes.

To rebuild only the browser MobileNet, use the [fine-tuning environment](../fine_tuning/README.md), install `web/requirements-export.txt`, and run `python -m web.export_mobilenet` from the repository root. This checks the published checkpoint hash, then writes `MNV3.onnx` and `mobilenet.json`. The private FastAPI reference remains scoped to A1–B2.

With the verified FastAPI runtime on loopback port 8000, run `TUMOR_TEST_LOCAL=1 npm run test:showcase -- --workers=1` from `web/frontend`. The test runner compares synthetic inputs against PyTorch, including probabilities, crop coordinates, heatmap pixels and matched controls. These are software equivalence checks. They do not evaluate clinical performance.

## Private CPU service

For the PyTorch reference and local development examples use the [local setup](README.md#local-development). The optional Docker image uses the same Python entry point and integrity checks. Its build context allows only source, configs and dependencies. Keep it on a trusted local Docker engine. The API has no authentication. Bind only to loopback, and do not expose the port through a tunnel or public proxy.

From the repository root, with the original local dataset and verified archive available, use these commands as an alternative to the existing Uvicorn process. Only one process can own port 8000.

```bash
docker build -f web/backend/Dockerfile -t tumor-paradox-api:local .
docker run --rm --read-only --tmpfs /tmp:rw,nosuid,nodev,size=256m \
  --user "$(id -u):$(id -g)" -p 127.0.0.1:8000:8000 \
  --mount "type=bind,src=$PWD/Data,dst=/app/Data,readonly" \
  --mount "type=bind,src=$HOME/tumor-paradox-phase7/recovered-final-checkpoints.zip,dst=/private/checkpoints.zip,readonly" \
  tumor-paradox-api:local
```

The container defaults to `TUMOR_DEVICE=cpu` and `TUMOR_CHECKPOINTS=/private/checkpoints.zip`. Change the host-side source path if needed. No model or dataset is packaged. The loader needs the reviewed implementation, manifests and development data even for uploaded images. The read-only Data mount makes the local dataset accessible to the process. Do not copy it to a host. Temporary checkpoint extraction uses the in-memory /tmp mount.

Check `curl -fsS http://127.0.0.1:8000/api/health` for `inference_available: true` and `curl -fsS http://127.0.0.1:8000/api/models` for all four models. The container health check uses the latter because the service can be live while verification has failed. If unavailable, check mount paths, permissions and the verified source revision. Preserve the baseline and model hashes.

## Hosting decision

Vercel serves the static frontend independently of model startup. Keep inference local under the project's image-transfer restrictions. [Hugging Face Spaces](https://huggingface.co/docs/hub/spaces-overview) documents 2 CPU cores, 16 GB RAM and 50 GB of temporary storage on the default environment, with a paid plan required to create compute Spaces. [Render Free](https://render.com/docs/free) spins down after 15 idle minutes and uses ephemeral storage. Neither option removes the private runtime dependencies. Any future hosted inference service needs separate authorization for data handling, authenticated access, request limits and a verified resource test before enabling uploads.
