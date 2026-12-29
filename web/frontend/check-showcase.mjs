import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { strict as assert } from 'node:assert'

// Vite copies public/ verbatim. Reject unexpected files even if nothing imports them.
const required = new Set(['index.html', 'brain.svg', 'brain.webp', 'anatomy.glb', 'sections.webp'])
for (const name of readdirSync('dist', { recursive: true, encoding: 'utf8' })) {
  if (name === 'assets' || required.delete(name)) continue
  assert.match(name, /^assets\/[\w.-]+\.(js|css|woff2?)$/, 'Unexpected public asset: ' + name)
  if (!/\.(js|css)$/.test(name)) continue
  const code = readFileSync(join('dist', name), 'utf8')
  assert(!/examples\.local|data:image\/png;base64,[A-Za-z0-9+/]{8000}|image_base64|TUMOR_CHECKPOINTS/.test(code),
    'Local data or upload code in ' + name)
}
assert.equal(required.size, 0, 'Missing public assets: ' + [...required].join(', '))
console.log('Showcase asset check passed.')
