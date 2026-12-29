import { expect, test } from '@playwright/test'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import samples from '../src/experiments/samples.json' with { type: 'json' }

test('the production build excludes local figures and contains only verified sample PNGs', () => {
  const expected = new Map(Object.entries(samples).map(([name, hash]) => ['samples/' + name, hash]))
  expect(expected.size).toBe(6)
  for (const asset of readdirSync('dist', { recursive: true, encoding: 'utf8' })) {
    expect(asset).not.toMatch(/examples\.local|slices.*\.json$/i)
    if (/\.png$/i.test(asset)) {
      const hash = createHash('sha256').update(readFileSync('dist/' + asset)).digest('base64')
      expect(expected.get(asset)).toBe('sha256-' + hash)
      expected.delete(asset)
    }
    if (asset.endsWith('.js')) {
      const code = readFileSync('dist/' + asset, 'utf8')
      expect(code).not.toMatch(/examples\.local\/[\w-]+\.(png|json)/)
      expect(code).not.toMatch(/data:image\/png;base64,[A-Za-z0-9+/]{8000}/)
    }
  }
  expect(expected.size).toBe(0)
})

test('the 3D story loads, pauses, reverses and cleans up on navigation', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text())
  })
  await page.goto('/')
  const stage = page.locator('.stage')
  const canvas = stage.locator('canvas')
  await expect(stage).toHaveAttribute('data-live', 'true', { timeout: 12000 })
  await expect(canvas).toBeVisible()
  await page.getByRole('button', { name: 'Pause animation' }).click()
  await page.getByRole('link', { name: 'Scroll to explore' }).click()
  await expect(page.getByText('Illustrative cross-sections')).toHaveCSS('opacity', '1')
  await page.getByRole('button', { name: 'Resume animation' }).click()
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
  await expect(page.locator('.opening')).toHaveCSS('opacity', '1')
  await expect(page.getByText('Illustrative cross-sections')).toHaveCSS('opacity', '0')
  await page.locator('.dataset').scrollIntoViewIfNeeded()
  await expect(page.locator('.metrics dd')).toHaveText(['233', '3,064', '3', '4'])
  await page.getByRole('link', { name: 'Explore MRI Lab' }).click()
  await expect(page).toHaveURL(/mri-lab$/)
  await expect(canvas).toHaveCount(0)
  await page.goBack()
  await expect(stage).toHaveAttribute('data-live', 'true', { timeout: 12000 })
  await page.getByRole('link', { name: 'Run an Experiment' }).click()
  await expect(page).toHaveURL(/experiments$/)
  expect(errors).toEqual([])
})

for (const mode of ['reduced motion', 'no WebGL'] as const) {
  test(mode + ' preserves the illustrated, readable story', async ({ page }) => {
    if (mode === 'reduced motion') {
      await page.emulateMedia({ reducedMotion: 'reduce' })
    } else {
      await page.addInitScript(() => {
        const getContext = HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext = new Proxy(getContext, {
          apply(target, canvas, args) {
            return args[0] === 'webgl2' ? null : Reflect.apply(target, canvas, args)
          }
        })
      })
    }
    await page.goto('/')
    await expect(page.locator('.stage')).toHaveAttribute('data-static', 'true')
    await expect(page.locator('canvas')).toHaveCount(0)
    await expect(page.locator('.anatomy')).toHaveCSS('opacity', '1')
    await page.getByText('Scroll to explore').click()
    await expect(page.locator('#study-title')).toBeInViewport()
    await expect(page.locator('.story-step')).toHaveCount(3)
    await page.getByRole('link', { name: 'Home', exact: true }).click()
    await expect(page.locator('#project-title')).toBeInViewport()
  })
}

test('brain rotation supports drag, keyboard and buttons while paused', async ({ page }) => {
  await page.goto('/')
  const rotation = page.getByRole('slider', { name: 'Rotate brain illustration' })
  await expect(rotation).toBeVisible({ timeout: 12000 })
  await page.getByRole('button', { name: 'Pause animation' }).click()
  const box = (await rotation.boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 100, y)
  await page.mouse.up()
  await expect(rotation).toHaveAttribute('aria-valuenow', '24')
  await rotation.press('ArrowLeft')
  await expect(rotation).toHaveAttribute('aria-valuenow', '19')
  await rotation.press('Home')
  await expect(rotation).toHaveAttribute('aria-valuenow', '-58')
  await rotation.press('Escape')
  await page.getByRole('button', { name: 'Rotate right' }).click()
  await expect(rotation).toHaveAttribute('aria-valuenow', '15')
  await page.getByRole('button', { name: 'Reset view' }).click()
  await expect(rotation).toBeFocused()
  await expect(rotation).toHaveAttribute('aria-valuenow', '0')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(rotation).toHaveCount(0)
  await expect(page.locator('.anatomy')).toHaveCSS('opacity', '1')
})

test('direct chapter links preserve the reading position on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#study')
  await expect(page.locator('#study')).toBeFocused()
  await expect(page.getByRole('link', {name: 'Inspect an MRI slice'})).toBeInViewport()
  await expect(page.getByRole('slider', {name: 'Rotate brain illustration'})).toBeHidden()
})

test('local dataset links open the corresponding scan', async ({ page }) => {
  test.skip(process.env.TUMOR_TEST_LOCAL !== '1', 'Requires local development examples')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('http://127.0.0.1:5173/')
  await page.getByRole('link', {name: 'Inspect Glioma in MRI Lab'}).click()
  await expect(page.locator('.source select')).toHaveValue('Glioma')
})
