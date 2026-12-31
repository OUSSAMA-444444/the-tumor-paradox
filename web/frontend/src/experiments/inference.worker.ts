import * as ort from 'onnxruntime-web/wasm'
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import type { Model, Prediction, Upload } from './api'
import { catalog, sha256 } from './manifest.json'
import { sha256 as mobilenetHash } from './mobilenet.json'
import { mobileNetInput } from './mobilenet-input'
import { encode } from './decode'
import { control, prepare, previewSlice, type Slice } from './prepare'

ort.env.wasm.numThreads = 1
ort.env.wasm.wasmPaths = { wasm: new URL(wasm, self.location.href).href }
const labels = catalog.class_order
const modelHashes = { ...sha256, MNV3: mobilenetHash }
const sessions = new Map<Model, ort.InferenceSession>()

async function session(model: Model) {
  const cached = sessions.get(model)
  if (cached) return cached
  if (!Object.hasOwn(modelHashes, model)) throw Error('Unknown classifier.')
  const response = await fetch('/models/' + model + '.onnx', { redirect: 'error' })
  if (!response.ok) throw Error('Could not download ' + model + '. Check your connection and retry.')
  const bytes = await response.arrayBuffer()
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  if (Array.from(digest, (x) => x.toString(16).padStart(2, '0')).join('') !== modelHashes[model])
    throw Error('Model verification failed. Reload the page and retry.')
  const loaded = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] })
  sessions.set(model, loaded)
  return loaded
}

function nativeInput(model: Model, slice: Slice, hidden?: Uint8ClampedArray) {
  const crop = model.startsWith('B')
  if (crop && !slice.roi) throw Error('An aligned expert mask is required for this model.')
  const roi = crop ? slice.roi : null
  const [x, y, w, h] = roi ?? [0, 0, slice.width, slice.height]
  const pixels = new Float32Array(w * h)
  for (let row = 0; row < h; row++) {
    const start = (y + row) * slice.width + x
    pixels.set(slice.image.subarray(start, start + w), row * w)
  }
  hidden?.forEach((value, i) => {
    if (value) pixels[i] = 0
  })
  return { roi, pixels, height: h, width: w }
}

async function run(model: Model, slice: Slice, hidden?: Uint8ClampedArray, explain = false) {
  const mobile = model === 'MNV3' ? mobileNetInput(slice) : null
  const { roi, pixels, height: h, width: w } = mobile
    ? { ...mobile, height: mobile.size, width: mobile.size }
    : nativeInput(model, slice, hidden)
  const runtime = await session(model)
  const image = new ort.Tensor('float32', pixels, [1, 1, h, w])
  const start = performance.now()
  const output = await runtime.run({ image }, explain ? ['probabilities', 'heatmaps'] : ['probabilities'])
  const scores = Array.from(output.probabilities.data as Float32Array)
  if (
    scores.length !== 3 ||
    scores.some((x) => !Number.isFinite(x) || x < 0 || x > 1) ||
    Math.abs(scores.reduce((a, b) => a + b, 0) - 1) > 1e-5
  )
    throw Error('Invalid model scores.')
  const prediction: Prediction = {
    model,
    input_shape: [1, h, w],
    roi_xywh: roi,
    inference_ms: performance.now() - start,
    predicted_class: labels[scores.indexOf(Math.max(...scores))],
    probabilities: Object.fromEntries(labels.map((label, i) => [label, scores[i]])),
  }
  return { prediction, maps: output.heatmaps?.data as Float32Array }
}

type Request =
  | { path: 'preview'; body: Upload }
  | { path: 'predict' | 'occlusion'; body: { source: Upload; model: Model } }
  | { path: 'compare'; body: { source: Upload; models: Model[] } }
  | { path: 'gradcam'; body: { source: Upload; model: Model; target: string } }
async function execute({ path, body }: Request) {
  if (path === 'preview') return previewSlice(await prepare(body))
  const slice = await prepare(body.source)
  if (path === 'predict') return (await run(body.model, slice)).prediction
  if (path === 'compare') {
    const results = []
    for (const id of body.models) results.push((await run(id, slice)).prediction)
    return results
  }
  const model = body.model
  if (path === 'gradcam') {
    const target = body.target
    const { prediction, maps } = await run(model, slice, undefined, true)
    const [, h, w] = prediction.input_shape
    const index = labels.indexOf(target)
    if (index < 0) throw Error('Unknown target class.')
    const map = maps.subarray(index * h * w, (index + 1) * h * w)
    const peak = map.reduce((a, b) => Math.max(a, b), 0)
    if (!Number.isFinite(peak) || peak <= 0) throw Error('No finite positive Grad-CAM signal for this class.')
    return {
      prediction,
      target,
      heatmap_png_base64: await encode(
        Uint8ClampedArray.from(map, (x) => (255 * x) / peak),
        w,
        h,
      ),
    }
  }
  if (path !== 'occlusion' || !model.startsWith('A') || !slice.mask)
    throw Error('Choose a whole-slice model and mask.')
  const { translated, ...meta } = control(slice)
  return {
    ...meta,
    original: (await run(model, slice)).prediction,
    tumor_occluded: (await run(model, slice, slice.mask)).prediction,
    matched_control: (await run(model, slice, translated)).prediction,
    control_mask_png_base64: await encode(translated, slice.width, slice.height),
  }
}

self.onmessage = async (event: MessageEvent<Request>) => {
  try {
    self.postMessage({ result: await execute(event.data) })
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'Browser inference failed.' })
  }
}
