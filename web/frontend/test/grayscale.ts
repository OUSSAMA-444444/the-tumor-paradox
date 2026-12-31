import { crc32, deflateSync } from 'node:zlib'

// Generate synthetic grayscale upload fixtures in memory. No patient files in tests.
export function grayscale(width: number, kind: boolean | 'two-tone' = false) {
  function chunk(type: string, data: Buffer) {
    const payload = Buffer.concat([Buffer.from(type), data])
    const length = Buffer.alloc(4)
    length.writeUInt32BE(data.length)
    const checksum = Buffer.alloc(4)
    checksum.writeUInt32BE(crc32(payload))
    return Buffer.concat([length, payload, checksum])
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width)
  header.writeUInt32BE(64, 4)
  header[8] = 8
  const pixels = Buffer.alloc((width + 1) * 64)
  for (let y = 0; y < 64; ++y) {
    for (let x = 0; x < width; ++x) {
      pixels[y * (width + 1) + 1 + x] = kind === 'two-tone'
        ? (x < width / 2 ? 100 : 180)
        : kind ? Number(x >= 12 && x < 32 && y >= 10 && y < 25)
        : 1 + ((x * y + y) % 254)
    }
  }
  const buffer = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0)),
  ])
  return { name: 'test.png', mimeType: 'image/png', buffer }
}
