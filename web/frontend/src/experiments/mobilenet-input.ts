import type { Box } from './api'
import { inputSize, marginPercent } from './mobilenet.json'
import { bounds, type Slice } from './prepare'

function squareCrop(slice: Slice, mask: Uint8ClampedArray): Box {
  const { width, height } = slice
  const [left, top, w, h] = bounds(mask, width, height, 0)
  const side = Math.ceil(Math.max(w, h) * (1 + 2 * marginPercent / 100))
  const cropWidth = Math.min(width, side), cropHeight = Math.min(height, side)
  const x = Math.max(0, Math.min(left - Math.floor((cropWidth - w) / 2), width - cropWidth))
  const y = Math.max(0, Math.min(top - Math.floor((cropHeight - h) / 2), height - cropHeight))
  return [x, y, cropWidth, cropHeight]
}

const precision = 2 ** 22

function weights(length: number) {
  const scale = length / inputSize
  const support = Math.max(1, scale)
  return Array.from({ length: inputSize }, (_, i) => {
    const center = (i + 0.5) * scale
    const start = Math.max(0, Math.floor(center - support + 0.5))
    const end = Math.min(length, Math.floor(center + support + 0.5))
    const values = Array.from({ length: end - start }, (_, j) =>
      Math.max(0, 1 - Math.abs((start + j - center + 0.5) / support)))
    const sum = values.reduce((a, b) => a + b, 0)
    return { start, coefficients: values.map(value => Math.round(value / sum * precision)) }
  })
}

function resize(crop: Uint8ClampedArray, width: number, height: number) {
  // Pillow's bilinear filter rounds its fixed-point result after each axis.
  const horizontal = weights(width)
  const vertical = weights(height)
  const rows = new Uint8ClampedArray(inputSize * height)
  for (let y = 0; y < height; y++) {
    horizontal.forEach(({ start, coefficients }, x) => {
      const sum = coefficients.reduce((value, weight, j) => value + crop[y * width + start + j] * weight, 0)
      rows[y * inputSize + x] = Math.floor(sum / precision + 0.5)
    })
  }
  const result = new Float32Array(inputSize * inputSize)
  vertical.forEach(({ start, coefficients }, y) => {
    for (let x = 0; x < inputSize; x++) {
      const sum = coefficients.reduce((value, weight, j) => value + rows[(start + j) * inputSize + x] * weight, 0)
      result[y * inputSize + x] = Math.min(255, Math.floor(sum / precision + 0.5))
    }
  })
  return result
}

export function mobileNetInput(slice: Slice) {
  if (!slice.mask) throw Error('An aligned expert mask is required for this model.')
  const roi = squareCrop(slice, slice.mask)
  const [x, y, w, h] = roi
  const foreground = slice.pixels.filter(value => value !== 0).sort()
  function percentile(q: number) {
    const rank = (foreground.length - 1) * q
    const lo = Math.floor(rank)
    return foreground[lo] + (foreground[Math.ceil(rank)] - foreground[lo]) * (rank - lo)
  }
  let low = percentile(0.01), high = percentile(0.99)
  const fallback = high <= low
  if (fallback) {
    low = slice.pixels.includes(0) ? 0 : foreground[0]
    high = foreground[foreground.length - 1]
  }
  const range = high - low
  const crop = new Uint8ClampedArray(w * h)
  for (let row = 0; row < h; row++) {
    for (let col = 0; col < w; col++) {
      const raw = slice.pixels[(y + row) * slice.width + x + col]
      if (!raw) continue
      const scaled = (raw - low) / range
      const value = Math.max(0, Math.min(1, fallback ? Math.fround(scaled) : scaled)) * 255
      crop[row * w + col] = fallback ? Math.fround(value) : value
    }
  }
  return { roi, pixels: resize(crop, w, h), size: inputSize }
}
