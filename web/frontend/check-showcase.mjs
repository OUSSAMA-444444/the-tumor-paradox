import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join, sep } from 'node:path'
import { strict as assert } from 'node:assert'

// Vite copies public/ verbatim. Reject unexpected files even if nothing imports them.
const required = new Set(['index.html', 'brain.svg', 'brain.webp', 'anatomy.glb', 'sections.webp', 'report.pdf'])
assert.equal(readFileSync('dist/report.pdf').subarray(0, 5).toString('ascii'), '%PDF-', 'Invalid project report')
const { sha256, catalog } = JSON.parse(readFileSync('src/experiments/manifest.json', 'utf8'))
const mobileNet = JSON.parse(readFileSync('src/experiments/mobilenet.json', 'utf8'))
const modelHashes = { ...sha256, [mobileNet.model.id]: mobileNet.sha256 }
const samples = JSON.parse(readFileSync('src/experiments/samples.json', 'utf8'))
for (const label of catalog.class_order) {
  for (const suffix of ['.png', '-mask.png']) {
    const name = label.replaceAll(' ', '-') + suffix
    const path = 'samples/' + name
    const hash = createHash('sha256').update(readFileSync(join('dist', path))).digest('base64')
    assert.equal('sha256-' + hash, samples[name], 'Unverified sample: ' + name)
    required.add(path)
  }
}
for (const [model, hash] of Object.entries(modelHashes)) {
  const path = 'models/' + model + '.onnx'
  assert.equal(
    createHash('sha256')
      .update(readFileSync(join('dist', path)))
      .digest('hex'),
    hash,
  )
  required.add(path)
}
for (const entry of readdirSync('dist', { recursive: true, encoding: 'utf8' })) {
  const name = entry.replaceAll(sep, '/')
  if (name === 'models' || name === 'samples' || name === 'assets' || required.delete(name)) continue
  assert.match(name, /^assets\/[\w.-]+\.(js|css|woff2?|wasm)$/, 'Unexpected public asset: ' + name)
  if (!/\.(js|css)$/.test(name)) continue
  const code = readFileSync(join('dist', name), 'utf8')
  assert(
    !/examples\.local|data:image\/png;base64,[A-Za-z0-9+/]{8000}|TUMOR_CHECKPOINTS/.test(code),
    'Local data in ' + name,
  )
}
assert.equal(required.size, 0, 'Missing public assets: ' + [...required].join(', '))
console.log('Showcase asset check passed.')
