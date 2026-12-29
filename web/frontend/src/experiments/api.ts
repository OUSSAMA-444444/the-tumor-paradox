export type Model = 'A1' | 'A2' | 'B1' | 'B2'
export type Box = [number, number, number, number]
export type Upload = { image_base64: string, mask_base64?: string }
export type Input = {
  source: Upload | { example: string }
  image: string
  width: number
  height: number
  roi: Box | null
  fill: number
  maskPath?: string
  maskImage?: string
  contour?: string
  name: string
}
export type Catalog = {
  device: 'cpu' | 'cuda'
  models: { id: Model, input_kind: 'whole' | 'roi', pooling: 'aap' | 'spp' }[]
  class_order: string[]
  tumor_presence_detection: boolean
}
export type ExampleInfo = { id: string, label: string, width: number, height: number, has_mask: boolean }
export type Prediction = {
  model: Model
  predicted_class: string
  probabilities: Record<string, number>
  input_shape: [number, number, number]
  roi_xywh: Box | null
  inference_ms: number
}
export type Occlusion = {
  original: Prediction
  tumor_occluded: Prediction
  matched_control: Prediction
  control_mask_png_base64: string
  control_xywh: Box
  pixels_per_mask: number
}
export type Heatmap = { prediction: Prediction, heatmap_png_base64: string, target: string }
export type View = 'original' | 'gradcam' | 'tumor_occluded' | 'matched_control'
export const viewNames = {
  original: 'Original', gradcam: 'Grad-CAM', tumor_occluded: 'Tumor hidden', matched_control: 'Control hidden',
}
export const png = (data: string) => 'data:image/png;base64,' + data
export const title = (name: string) => name.charAt(0).toUpperCase() + name.slice(1)
export const percent = (score: number) => {
  if (score > 0 && score < .0005) return '<0.1%'
  if (score < 1 && score > .9995) return '>99.9%'
  return (score * 100).toFixed(1) + '%'
}

const unavailable = 'Local inference is unavailable. Check that FastAPI is running with the verified checkpoints.'

export async function api<T>(path: string, signal: AbortSignal, body?: unknown): Promise<T> {
  if (!['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
    throw new Error('Run the research API and website on localhost to use this workspace.')
  }
  let response: Response
  try {
    response = await fetch('/api/' + path, {
      signal, cache: 'no-store', redirect: 'error',
      ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
    })
  } catch {
    throw new Error(unavailable)
  }
  if (!response.headers.get('content-type')?.includes('application/json')) throw new Error(unavailable)
  const data = await response.json()
  if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : unavailable)
  return data
}

export async function readUpload(file: File, mask: boolean) {
  if (file.size === 0 || file.size > 1048576) throw new Error('Choose a nonempty file up to 1 MiB.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const isPNG = [137, 80, 78, 71, 13, 10, 26, 10].every((n, i) => bytes[i] === n)
  const isJPEG = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
  if (!isPNG && (mask || !isJPEG)) throw new Error(mask ? 'Select a binary PNG mask.' : 'Select a grayscale PNG or JPEG file.')
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(binary)
}

export async function preview(source: Upload, signal: AbortSignal): Promise<Input> {
  const result = await api<{
    image_png_base64: string, mask_png_base64: string | null, width: number, height: number,
    fill: number, roi_xywh: Box | null
  }>('preview', signal, source)
  return {
    source, name: 'Uploaded slice', image: png(result.image_png_base64),
    maskImage: result.mask_png_base64 ? png(result.mask_png_base64) : undefined,
    width: result.width, height: result.height, fill: result.fill, roi: result.roi_xywh,
  }
}
