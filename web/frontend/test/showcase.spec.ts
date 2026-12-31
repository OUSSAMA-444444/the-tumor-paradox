import { readdirSync } from 'node:fs'
import type { Prediction, Occlusion, Heatmap } from '../src/experiments/api'
import { expect, test } from '@playwright/test'
import { report } from '../src/navigation'
import { grayscale } from './grayscale'

for (const width of [390, 1280]) {
  test('public deep links and browser inference at ' + width, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 844 })
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text().slice(0, 180))
    })
    const weights = new Set<string>()
    page.on('request', (request) => {
      const url = new URL(request.url())
      if (
        request.method() !== 'GET' ||
        url.pathname.startsWith('/api/') ||
        (url.protocol.startsWith('http') && url.origin !== baseURL)
      )
        errors.push(url.pathname)
      if (url.pathname.endsWith('.onnx')) weights.add(url.pathname)
    })
    for (const path of ['/', '/mri-lab', '/models', '/about', '/results', '/experiments']) {
      const response = await page.goto(path)
      expect(response?.headers()['content-security-policy']).toContain("connect-src 'self'")
      await expect(page.locator('h1')).toBeVisible()
      if (path === '/')
        await expect(page.locator('.stage')).toHaveAttribute('data-live', 'true', { timeout: 15000 })
      if (path === '/mri-lab') await expect(page.getByText(/Illustration only/)).toBeVisible()
      if (path === '/results' || path === '/about')
        await expect(page.getByRole('link', { name: 'Read the report (PDF)' })).toHaveAttribute('href', report)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    }
    await expect(page.getByText(/On device/)).toBeVisible()
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await expect(button('Meningioma')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.exp-samples button')).toHaveCount(3)
    await expect(button('Tumor mask')).toHaveAttribute('aria-pressed', 'true')
    expect(weights.size).toBe(0)
    await button('Upload').click()
    await expect(page.locator('.scan-frame')).toHaveCount(0)
    await expect(page.locator('.exp-model').last()).toBeDisabled()
    await page.getByLabel('MRI file').setInputFiles(grayscale(73))
    await page.getByText('Add expert mask').waitFor()
    await page.getByLabel('Mask file').setInputFiles(grayscale(48, true))
    await expect(page.getByRole('alert')).toContainText('dimensions')
    await page.getByLabel('Mask file').setInputFiles(grayscale(73, true))
    await page.getByText('Remove mask').waitFor()
    expect(weights.size).toBe(0)
    await page.getByText('Select all').click()
    await expect(button('Compare 5 models')).toBeDisabled()
    await page.getByRole('checkbox', { name: /de-identified brain MRI/ }).check()
    await page.getByText('Compare 5 models').click()
    await expect(page.locator('.model-results button')).toHaveCount(5, { timeout: 15000 })
    expect(weights.size).toBe(5)
    await page.getByText('Hide tumor', { exact: true }).click()
    await expect(page.locator('.effects button')).toHaveCount(3)
    await page.locator('.model-results button').nth(3).click()
    await page.getByText('Grad-CAM', { exact: true }).click()
    await expect(page.locator('.heat-legend')).toBeVisible()
    await expect(page.locator('.scan-frame > svg')).toHaveAttribute('viewBox', '8 7 28 21')
    await button('Examples').click()
    await expect(page.locator('.heat-legend, .score-header')).toHaveCount(0)
    await expect(page.locator('.scan-heading')).toContainText('512 × 512')
    await expect(page.locator('.exp-model').last()).toBeEnabled()
    await button('Compare 5 models').click()
    await expect(page.locator('.score-header')).toContainText('A1')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await page.getByText('View the recorded masking experiment').click()
    await expect(page.getByText(/Recorded experiment/)).toBeVisible()
    await expect(page).toHaveTitle(/Recorded experiment/)
    await page.getByRole('button', { name: 'A2' }).click()
    await expect(page.getByRole('heading', { name: 'Masking results A2' })).toBeVisible()
    expect(errors).toEqual([])
  })
}

test('all three built-in pairs support comparison, masking and Grad-CAM without uploads', async ({ page }) => {
  test.setTimeout(60000)
  const unexpected: string[] = []
  page.on('request', request => {
    if (request.method() !== 'GET' || request.url().includes('/api/')) unexpected.push(request.url())
  })
  await page.goto('/experiments')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('Select all').click()
  for (const [name, pixels] of [['Meningioma', '8,221'], ['Glioma', '6,289'], ['Pituitary tumor', '11,524']]) {
    await button(name).click()
    await expect(page.locator('.sample-label')).toContainText(name)
    await expect(page.locator('.score-header, .heat-legend')).toHaveCount(0)
    await button('Compare 5 models').click()
    const models = page.locator('.model-results button')
    await expect(models).toHaveCount(5, { timeout: 15000 })
    for (let i = 0; i < 5; i++) {
      await models.nth(i).click()
      await button('Grad-CAM').click()
      await expect(page.locator('.heat-legend')).toBeVisible()
      if (i >= 2) {
        await expect(page.locator('.scan-heading')).toContainText('Tumor ROI')
        continue
      }
      await button('Hide tumor').click()
      await expect(page.locator('.effects')).toContainText(pixels + ' pixels')
      await button('Control').click()
      await expect(page.locator('.score-header')).toContainText('Control hidden')
    }
  }
  expect(unexpected).toEqual([])
})

test('MobileNet uses the fine-tuned checkpoint and its own crop policy', async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const selector = page.getByRole('button', { name: /MNV3 MobileNetV3-Small/ })
  const scores = page.locator('.score-bars button')

  async function verifyPrediction(crop: string, expected: number[]) {
    await button('Run Prediction').click()
    await expect(page.locator('.score-header')).toContainText('MobileNetV3-Small')
    await expect(page.locator('.scan-frame > svg')).toHaveAttribute('viewBox', crop)
    // Full-score tooltips retain more precision than the displayed percentages.
    for (const [i, percent] of expected.entries()) {
      const score = parseFloat((await scores.nth(i).getAttribute('title'))!)
      expect(Math.abs(score - percent)).toBeLessThan(0.003)
    }
  }

  await page.goto('/models')
  await selector.click()
  await expect(page.getByRole('heading', { name: /MobileNetV3-Small/ })).toBeVisible()
  await button('Frozen encoder 48 × 8 × 8').click()
  await expect(page.getByRole('heading', { name: 'ImageNet feature blocks' })).toBeVisible()
  await page.getByRole('link', { name: 'Try MobileNetV3-Small' }).click()
  await expect(selector).toHaveAttribute('aria-pressed', 'true')
  await button('Meningioma').click()
  // Reference probabilities from PyTorch with the published checkpoint and training preprocessing.
  await verifyPrediction('87 247 154 154', [86.90283, 13.04904, 0.04815])

  await button('Upload').click()
  await page.getByLabel('MRI file').setInputFiles(grayscale(64))
  await expect(button('Add expert mask')).toBeEnabled()
  await expect(selector).toBeDisabled()
  await page.getByLabel('Mask file').setInputFiles(grayscale(64, true))
  await selector.click()
  await page.getByRole('checkbox', { name: /de-identified brain MRI/ }).check()
  await verifyPrediction('8 4 28 28', [0.75566, 99.20014, 0.04419])
  await button('Grad-CAM').click()
  await expect(page.locator('.heat-legend')).toContainText('Glioma')
  await expect(button('Hide tumor')).toHaveCount(0)
})

test('guided demo runs real predictions and walks through both masking views', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('link', { name: 'Try the guided demo' }).click()
  await expect(page).toHaveURL(/experiments\?demo=1$/)
  const guide = page.getByRole('region', { name: 'Guided experiment' })
  await expect(guide.getByRole('heading', { name: /Compare a whole slice/ })).toBeVisible({ timeout: 15000 })
  await expect(page.locator('.model-results button')).toHaveCount(3)
  await expect(page.locator('.model-results')).toContainText('MNV3')
  await guide.getByRole('button', { name: 'Hide the tumor in this example' }).click()
  await expect(page.getByRole('slider', { name: 'Original and occluded split' })).toBeVisible({ timeout: 15000 })
  await expect(page.locator('.score-header')).toContainText('Tumor hidden')
  await guide.getByRole('button', { name: 'Show the matched control' }).click()
  await expect(page.locator('.score-header')).toContainText('Control hidden')
  await expect(guide).toContainText('the same number of pixels elsewhere')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  await guide.getByRole('link', { name: 'Exit guided demo' }).click()
  await expect(guide).toHaveCount(0)
  await expect(page).toHaveURL(/experiments$/)
})

test('rejects a two-tone graphic and asks for confirmation on replacement', async ({ page }) => {
  await page.goto('/experiments')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('Upload').click()
  const file = page.getByLabel('MRI file')
  await file.setInputFiles(grayscale(64, 'two-tone'))
  await expect(page.getByRole('alert')).toContainText('too few grayscale levels')
  await expect(button('Run Prediction')).toBeDisabled()
  await expect(page.locator('.score-header')).toHaveCount(0)

  await file.setInputFiles(grayscale(64))
  const confirmation = page.getByRole('checkbox', { name: /de-identified brain MRI/ })
  await expect(confirmation).toBeVisible()
  await expect(button('Run Prediction')).toBeDisabled()
  await confirmation.check()
  await button('Run Prediction').click()
  await expect(page.locator('.score-header')).toBeVisible({ timeout: 15000 })
  await expect(page.getByText(/A high score cannot confirm/)).toBeVisible()
  await file.setInputFiles(grayscale(72))
  await expect(page.locator('.scan-heading')).toContainText('72 × 64')
  await expect(confirmation).not.toBeChecked()
  await expect(button('Run Prediction')).toBeDisabled()
  await expect(page.locator('.score-header')).toHaveCount(0)
})

test('a mismatched sample mask leaves uploads available and allows retry', async ({ page }) => {
  await page.route('**/samples/glioma-mask.png', route => route.fulfill({
    path: 'public/samples/meningioma-mask.png', contentType: 'image/png',
  }), { times: 1 })
  await page.goto('/experiments')
  await expect(page.getByRole('alert')).toContainText('Could not load the examples')
  await page.getByLabel('MRI file').setInputFiles(grayscale(64))
  await expect(page.locator('.scan-heading')).toContainText('64 × 64')
  await page.getByRole('button', { name: 'Examples' }).click()
  await expect(page.locator('.exp-samples button')).toHaveCount(3)
  await expect(page.locator('.scan-heading')).toContainText('512 × 512')
})

test('rejects altered weights before producing scores', async ({ page }) => {
  await page.route('**/models/A1.onnx', (route) => route.fulfill({ body: 'invalid' }))
  await page.goto('/experiments')
  await page.getByText('Run Prediction').click()
  await expect(page.getByRole('alert')).toContainText('Model verification failed')
  await expect(page.locator('.score-header')).toHaveCount(0)
})

test('ONNX matches local PyTorch on synthetic pixels', async ({ page, request }) => {
  test.skip(process.env.TUMOR_TEST_LOCAL !== '1', 'Requires verified local FastAPI runtime')
  const source = {
    image_base64: grayscale(73).buffer.toString('base64'),
    mask_base64: grayscale(73, true).buffer.toString('base64'),
  }
  await page.goto('/experiments')
  const script = readdirSync('dist/assets').find((name) => name.startsWith('inference.worker-'))
  const worker = await page.evaluateHandle((url) => new Worker(url, { type: 'module' }), '/assets/' + script)
  // Only the test runner sends a synthetic fixture to the loopback reference API.
  async function both<T>(path: string, fields: object) {
    const body = { ...fields, source }
    const reference = await request.post('http://127.0.0.1:8000/api/' + path, { data: body })
    expect(reference.ok()).toBe(true)
    const actual = await worker.evaluate(
      (w, msg) =>
        new Promise<T>((resolve, reject) => {
          w.onmessage = ({ data }) => (data.error ? reject(Error(data.error)) : resolve(data.result))
          w.postMessage(msg)
        }),
      { path, body },
    )
    return [actual, (await reference.json()) as T]
  }
  function scores(a: Prediction, b: Prediction) {
    expect(a.predicted_class).toBe(b.predicted_class)
    expect(a.roi_xywh).toEqual(b.roi_xywh)
    for (const [label, p] of Object.entries(b.probabilities)) {
      expect(Math.abs(a.probabilities[label] - p)).toBeLessThan(1e-5)
    }
  }
  async function pixelError(a: string, b: string) {
    return page.evaluate(
      async ([one, two]) => {
        const images = await Promise.all(
          [one, two].map(async (encoded) => {
            const image = new Image()
            image.src = 'data:image/png;base64,' + encoded
            await image.decode()
            const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d')!
            ctx.drawImage(image, 0, 0)
            return ctx.getImageData(0, 0, image.width, image.height)
          }),
        )
        const [x, y] = images
        if (x.width !== y.width || x.height !== y.height) throw Error('Shape mismatch')
        return x.data.reduce((d, v, i) => Math.max(d, Math.abs(v - y.data[i])), 0)
      },
      [a, b],
    )
  }
  const models = ['A1', 'A2', 'B1', 'B2']
  const [a, b] = await both<Prediction[]>('compare', { models })
  expect(a).toHaveLength(4)
  a.forEach((value, i) => scores(value, b[i]))
  for (const model of models) {
    const [map, ref] = await both<Heatmap>('gradcam', { model, target: 'pituitary tumor' })
    expect(await pixelError(map.heatmap_png_base64, ref.heatmap_png_base64)).toBeLessThanOrEqual(1)
    if (model.startsWith('B')) continue
    const [masked, reference] = await both<Occlusion>('occlusion', { model })
    expect(await pixelError(masked.control_mask_png_base64, reference.control_mask_png_base64)).toBe(0)
    scores(masked.tumor_occluded, reference.tumor_occluded)
    scores(masked.matched_control, reference.matched_control)
  }
  await worker.evaluate((w) => w.terminate())
})
