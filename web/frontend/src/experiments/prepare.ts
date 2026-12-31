import type { Box, Upload } from './api'
import { decode, encode } from './decode'
import { minStd } from './manifest.json'

export function bounds(mask: Uint8ClampedArray, width: number, height: number, margin: number): Box {
  let left = width,
    top = height,
    right = 0,
    bottom = 0
  mask.forEach((value, i) => {
    if (!value) return
    const x = i % width,
      y = Math.floor(i / width)
    left = Math.min(left, x)
    top = Math.min(top, y)
    right = Math.max(right, x + 1)
    bottom = Math.max(bottom, y + 1)
  })
  if (!right) throw Error('The tumor mask is empty.')
  const dx = Math.ceil(((right - left) * margin) / 100),
    dy = Math.ceil(((bottom - top) * margin) / 100)
  left = Math.max(0, left - dx)
  top = Math.max(0, top - dy)
  return [left, top, Math.min(width, right + dx) - left, Math.min(height, bottom + dy) - top]
}

export async function prepare(source: Upload) {
  const { pixels, width, height } = await decode(source.image_base64)
  const values = pixels.filter((x) => x !== 0)
  const mean = values.reduce((a, b) => a + b, 0) / values.length
  const std = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length)
  if (!(std > minStd)) throw Error('The image needs nonzero foreground with varying intensity.')
  // Reject low-detail graphics. A range of intensities cannot establish that an image is MRI.
  const levels = new Set<number>()
  for (const value of values) {
    levels.add(value)
    if (levels.size === 8) break
  }
  if (levels.size < 8) throw Error('This image has too few grayscale levels. Choose an original brain MRI slice.')
  const image = Float32Array.from(pixels, (x) => (x ? (x - mean) / std : 0))
  let mask: Uint8ClampedArray | null = null
  let roi: Box | null = null
  if (source.mask_base64) {
    const m = await decode(source.mask_base64, true)
    if (m.width !== width || m.height !== height) throw Error('The mask must match the MRI dimensions.')
    const on = m.pixels.includes(255) ? 255 : 1
    if (m.pixels.some((v) => v !== 0 && v !== on)) throw Error('Use a binary mask with values 0 and 1 or 255.')
    mask = Uint8ClampedArray.from(m.pixels, (x) => (x ? 255 : 0))
    roi = bounds(mask, width, height, 20)
    if (Math.min(roi[2], roi[3]) < 9) throw Error('The annotated ROI must be at least 9 pixels on each side.')
  }
  return { image, pixels, width, height, mask, roi, mean }
}

export type Slice = Awaited<ReturnType<typeof prepare>>

export async function previewSlice({ pixels, width, height, mean, mask, roi }: Slice) {
  const sorted = pixels.slice().sort()
  const rank = (sorted.length - 1) * 0.999
  const lo = Math.floor(rank)
  const window = sorted[lo] + (sorted[Math.ceil(rank)] - sorted[lo]) * (rank - lo)
  const scale = 255 / (window || sorted[sorted.length - 1])
  return {
    width,
    height,
    fill: Math.min(255, Math.round(mean * scale)),
    roi_xywh: roi,
    image_png_base64: await encode(
      Uint8ClampedArray.from(pixels, (x) => x * scale),
      width,
      height,
    ),
    mask_png_base64: mask ? await encode(mask, width, height) : null,
  }
}

// Each row is a bitset. Test exact mask translations in increasing distance,
// keeping the first row-major position for ties, as in matched_control().
export function control({ mask, pixels, width, height }: Slice) {
  if (!mask) throw Error('A mask is required.')
  const [left, top, w, h] = bounds(mask, width, height, 0)
  const shape = Array<bigint>(h).fill(0n)
  const blocked = Array<bigint>(height).fill(0n)
  let count = 0
  const bits = Array.from({ length: width }, (_, i) => 1n << BigInt(i))
  for (let i = 0; i < pixels.length; i++) {
    const y = Math.floor(i / width),
      x = i % width
    if (mask[i] || !pixels[i]) blocked[y] |= bits[x]
    if (mask[i]) {
      shape[y - top] |= bits[x - left]
      count++
    }
  }
  const stride = width - w + 1
  const positions = Array.from({ length: stride * (height - h + 1) }, (_, i) => i)
  const distance = (i: number) => (Math.floor(i / stride) - top) ** 2 + ((i % stride) - left) ** 2
  positions.sort((a, b) => distance(a) - distance(b))
  const rows = shape
    .map((_, y) => y)
    .filter((y) => shape[y])
    .sort((a, b) => Math.abs(a - h / 2) - Math.abs(b - h / 2))
  for (const pos of positions) {
    const x = pos % stride,
      y = Math.floor(pos / stride),
      shift = BigInt(x)
    if (rows.some((r) => (shape[r] << shift) & blocked[y + r])) continue
    const translated = new Uint8ClampedArray(mask.length)
    const delta = (y - top) * width + x - left
    mask.forEach((v, i) => {
      if (v) translated[i + delta] = v
    })
    return { translated, control_xywh: [x, y, w, h], pixels_per_mask: count }
  }
  throw Error('No disjoint, equal-area control fits in the foreground.')
}
