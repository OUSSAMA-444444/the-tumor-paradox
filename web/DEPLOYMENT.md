# Vercel frontend and private inference

## Vercel settings

Use a revision that contains the Phase 9 files. A Git integration can only build files present in the selected remote revision. If importing the repository, configure these settings before starting a deployment.

| Setting | Value |
| --- | --- |
| [Root Directory](https://vercel.com/docs/monorepos) | `web/frontend` |
| Framework preset | Vite |
| [Node.js version](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions) | 22.x |
| Install Command | `npm ci` |
| Build Command | `npm run build:showcase` |
| Output Directory | `dist` |
| Environment variables | None |

[vercel.json](frontend/vercel.json) supplies the commands, security headers and the [Vite SPA rewrite](https://vercel.com/docs/frameworks/frontend/vite#using-vite-to-make-spas) for direct visits and refreshes. Clear conflicting dashboard overrides. Keep files outside the root directory excluded. Never upload the working tree from the repository root or add checkpoints, manifests, MRI files, local previews or credentials to Vercel.

The static build includes the 3D atlas, illustrated MRI Lab, architecture explorer, study results and About. **Experiments** compares recorded A1 and A2 masking results for development patients. It uses the same verified aggregate snapshot as Results. There is no public inference endpoint. The build excludes the upload workspace and requires no API key or backend origin.

### Local rehearsal

From `web/frontend` with the locked dependencies installed, run the following commands separately.

```bash
npm run test:showcase
npm run preview -- --mode showcase --host 127.0.0.1 --port 5183 --strictPort
```

The test builds the showcase, checks the output for unexpected assets and local upload code, and exercises desktop and mobile routes in Chrome. Preview uses the configured response headers and disables the local API proxy. Check [Experiments](http://127.0.0.1:5183/experiments) and reload [MRI Lab](http://127.0.0.1:5183/mri-lab). A local preview cannot verify Vercel routing. After a separately authorized deployment, repeat the refresh checks on the actual site, verify that A2 changes the masking table and confirm the Network panel shows no API requests. If the build check fails, inspect the reported filename before publishing.

## Private CPU service

For real predictions use the [local setup](README.md#local-development). The optional Docker image uses the same Python entry point and integrity checks. Its build context allows only source, configs and dependencies. Keep it on a trusted local Docker engine. The API has no authentication. Bind only to loopback, and do not expose the port through a tunnel or public proxy.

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
