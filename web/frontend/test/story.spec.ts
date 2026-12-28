import { expect, test } from '@playwright/test'
import { readdirSync, readFileSync } from 'node:fs'

test('the production build excludes development figures', () => {
  for (const asset of readdirSync('dist', { recursive: true, encoding: 'utf8' })) {
    expect(asset).not.toMatch(/examples\.local|slices.*\.json$|(?:glioma|meningioma|pituitary-tumor).*\.png$/i)
    if (asset.endsWith('.js')) {
      const code = readFileSync('dist/' + asset, 'utf8')
      expect(code).not.toMatch(/examples\.local\/[\w-]+\.(png|json)/)
      expect(code).not.toMatch(/data:image\/png;base64,[A-Za-z0-9+/]{8000}/)
    }
  }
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
