// Decode intensity samples before display windowing. Canvas would truncate 16-bit PNGs.
function dimensions(width: number, height: number) {
  if (width < 9 || height < 9 || width > 512 || height > 512)
    throw Error('Each side must be between 9 and 512 pixels.')
}

function paeth(a: number, b: number, c: number) {
  const x = Math.abs(b - c),
    y = Math.abs(a - c),
    z = Math.abs(a + b - 2 * c)
  return x <= y && x <= z ? a : y <= z ? b : c
}

async function png(bytes: Uint8Array<ArrayBuffer>, mask: boolean) {
  if (bytes.length < 33 || ![137, 80, 78, 71, 13, 10, 26, 10].every((value, i) => bytes[i] === value))
    throw Error('Invalid PNG header.')
  const view = new DataView(bytes.buffer)
  const width = view.getUint32(16),
    height = view.getUint32(20),
    depth = bytes[24]
  dimensions(width, height)
  if (bytes[25] || bytes[26] || bytes[27] || bytes[28] || !(depth === 8 || depth === 16 || (mask && depth === 1)))
    throw Error('Use a non-interlaced grayscale PNG without transparency.')
  const blocks: Uint8Array<ArrayBuffer>[] = []
  let ended = false
  for (let i = 8; i < bytes.length; ) {
    if (i + 12 > bytes.length) throw Error('Incomplete PNG.')
    const length = view.getUint32(i)
    const type = String.fromCharCode(...bytes.subarray(i + 4, i + 8))
    const end = i + 8 + length
    if (end + 4 > bytes.length || (i === 8 && (type !== 'IHDR' || length !== 13))) throw Error('Invalid PNG.')
    let crc = -1
    for (let k = i + 4; k < end; k++) {
      crc ^= bytes[k]
      for (let j = 0; j < 8; j++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
    }
    if (~crc >>> 0 !== view.getUint32(end)) throw Error('PNG checksum mismatch.')
    if (['acTL', 'tRNS', 'eXIf'].includes(type))
      throw Error('Remove animation, transparency and EXIF metadata first.')
    if (type === 'IDAT') blocks.push(bytes.subarray(i + 8, end))
    if (type === 'IEND') {
      ended = length === 0 && end + 4 === bytes.length
      break
    }
    i = end + 4
  }
  if (!ended || !blocks.length) throw Error('Incomplete PNG.')
  const stride = Math.ceil((width * depth) / 8),
    step = Math.ceil(depth / 8)
  const raw = new Uint8Array((stride + 1) * height)
  const reader = new Blob(blocks).stream().pipeThrough(new DecompressionStream('deflate')).getReader()
  let offset = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    if (offset + value.length > raw.length) {
      await reader.cancel()
      throw Error('Excess PNG data.')
    }
    raw.set(value, offset)
    offset += value.length
  }
  if (offset !== raw.length) throw Error('Incomplete PNG data.')
  const pixels = new Uint16Array(width * height)
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1) + 1,
      filter = raw[start - 1]
    if (filter > 4) throw Error('Invalid PNG row.')
    for (let x = 0; x < stride; x++) {
      const i = start + x
      const a = x >= step ? raw[i - step] : 0
      const b = y ? raw[i - stride - 1] : 0
      const c = y && x >= step ? raw[i - stride - 1 - step] : 0
      raw[i] +=
        filter === 4 ? paeth(a, b, c) : filter === 3 ? (a + b) >>> 1 : filter === 2 ? b : filter === 1 ? a : 0
    }
    for (let x = 0; x < width; x++) {
      pixels[y * width + x] =
        depth === 16
          ? raw[start + 2 * x] * 256 + raw[start + 2 * x + 1]
          : depth === 1
            ? (raw[start + (x >> 3)] >> (7 - (x % 8))) & 1
            : raw[start + x]
    }
  }
  return { width, height, pixels }
}

async function jpeg(bytes: Uint8Array<ArrayBuffer>) {
  const view = new DataView(bytes.buffer)
  let width = 0,
    height = 0
  for (let i = 2; i < bytes.length && bytes[i] === 255; ) {
    if (i + 4 > bytes.length) throw Error('Incomplete JPEG.')
    const marker = bytes[i + 1],
      length = view.getUint16(i + 2)
    if (length < 2 || marker === 0xda) break
    if (marker === 0xe1) throw Error('Remove JPEG metadata before selecting the image.')
    if ([0xc0, 0xc1, 0xc2].includes(marker)) {
      if (width || bytes[i + 9] !== 1 || bytes[i + 4] !== 8) throw Error('Use a single grayscale JPEG.')
      width = view.getUint16(i + 7)
      height = view.getUint16(i + 5)
    }
    i += 2 + length
  }
  dimensions(width, height)
  const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }), {
    colorSpaceConversion: 'none',
  })
  try {
    if (bitmap.width !== width || bitmap.height !== height) throw Error('Invalid image orientation.')
    const ctx = new OffscreenCanvas(width, height).getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    const data = ctx.getImageData(0, 0, width, height).data
    const pixels = new Uint16Array(width * height)
    for (let i = 0; i < pixels.length; i++) pixels[i] = data[4 * i]
    return { width, height, pixels }
  } finally {
    bitmap.close()
  }
}

export function decode(encoded: string, mask = false) {
  const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))
  if (bytes[0] === 137) return png(bytes, mask)
  if (!mask && bytes[0] === 255) return jpeg(bytes)
  throw Error('Invalid image format.')
}

export async function encode(values: Uint8ClampedArray, width: number, height: number) {
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d')!
  const image = ctx.createImageData(width, height)
  for (let i = 0; i < values.length; i++) {
    image.data.fill(values[i], 4 * i, 4 * i + 3)
    image.data[4 * i + 3] = 255
  }
  ctx.putImageData(image, 0, 0)
  const data = new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer())
  let binary = ''
  for (let i = 0; i < data.length; i += 8192) binary += String.fromCharCode(...data.subarray(i, i + 8192))
  return btoa(binary)
}
