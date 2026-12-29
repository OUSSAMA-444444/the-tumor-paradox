import { expect, test } from '@playwright/test'
import { crc32, deflateSync } from 'node:zlib'

// Generate synthetic grayscale upload fixtures in memory. No patient files in tests.
function grayscale(width: number, mask = false) {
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
      pixels[y*(width+1)+1+x] = mask ? Number(x >= 12 && x < 32 && y >= 10 && y < 25) : 1 + (x*y + y) % 254
    }
  }
  const buffer = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)), chunk('IEND', Buffer.alloc(0))])
  return {name: 'test.png', mimeType: 'image/png', buffer}
}

test('unavailable inference leaves no active prediction controls', async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({ status: 503, json: {detail: 'Inference unavailable'} }))
  await page.goto('/experiments')
  await expect(page.getByRole('alert')).toContainText('Inference unavailable')
  await expect(page.getByRole('button', {name: 'Run Prediction'})).toBeDisabled()
  await expect(page.locator('.score-header')).toHaveCount(0)
})

test.describe('verified local inference', () => {
  test.skip(process.env.TUMOR_TEST_LOCAL !== '1', 'Requires local Vite, FastAPI, examples and archive')
  test.use({baseURL: 'http://127.0.0.1:5173', reducedMotion: 'reduce'})

  test('compares original scores, both occlusions and a cropped Grad-CAM', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto('/experiments')
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await button('Meningioma').click()
    await button('Select all').click()
    const response = page.waitForResponse('**/api/compare')
    await button('Compare 4 models').click()
    const predictions = await (await response).json()
    await expect(page.locator('.model-results button')).toHaveCount(4)
    for (const [index, prediction] of predictions.entries()) {
      const row = page.locator('.model-results button').nth(index)
      await expect(row).toContainText(prediction.model)
      await expect(row.locator('span').first()).toHaveText(prediction.predicted_class, {ignoreCase: true})
    }
    await button('Hide tumor').click()
    const slider = page.getByRole('slider', {name:'Original and occluded split'})
    await expect(slider).toBeVisible()
    await expect(page.locator('.effects button')).toHaveCount(3)
    await slider.fill('15')
    await expect(slider).toHaveValue('15')
    await button('Control').click()
    await expect(page.locator('.score-header')).toContainText('Control hidden')
    await page.locator('.model-results button').last().click()
    await expect(slider).toHaveCount(0)
    await expect(button('Hide tumor')).toHaveCount(0)
    await button('Grad-CAM').click()
    await expect(page.locator('.heat-legend')).toBeVisible()
    const [x, y, w, h] = predictions[3].roi_xywh
    await expect(page.locator('.scan-frame > svg')).toHaveAttribute('viewBox', [x,y,w,h].join(' '))
    const heat = page.locator('.scan-frame image[filter]')
    for (const [attr,value] of Object.entries({x,y,width:w,height:h})) await expect(heat).toHaveAttribute(attr,String(value))
    await button('Glioma').click()
    await expect(page.locator('.score-header')).toHaveCount(0)
    await expect(heat).toHaveCount(0)
    await button('Compare 4 models').click()
    await expect(page.locator('.model-results')).toContainText('Models disagree')
    expect(errors).toEqual([])
  })

  test('validates images and masks, enables ROI only when aligned, clears stale results', async ({ page }) => {
    await page.goto('/experiments')
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await button('Upload').click()
    const file = page.getByLabel('MRI file')
    const mask = page.getByLabel('Mask file')
    await file.setInputFiles({ ...grayscale(64), buffer: Buffer.from('invalid') })
    await expect(page.getByRole('alert')).toContainText('grayscale')
    await file.setInputFiles({ ...grayscale(64), buffer: Buffer.alloc(1048577) })
    await expect(page.getByRole('alert')).toContainText('1 MiB')
    const drop = await page.evaluateHandle(data => {
      const transfer = new DataTransfer()
      transfer.items.add(new File([Uint8Array.from(data)], 'test.png', {type: 'image/png'}))
      return transfer
    }, Array.from(grayscale(64).buffer))
    await page.locator('.drop-zone').dispatchEvent('drop', { dataTransfer: drop })
    await expect(page.locator('.scan-heading')).toContainText('64 × 64')
    const roi = page.locator('.exp-model').nth(2)
    await expect(roi).toBeDisabled()
    await button('Run Prediction').click()
    await expect(page.locator('.score-bars button')).toHaveCount(3)
    await expect(button('Hide tumor')).toHaveCount(0)
    await mask.setInputFiles(grayscale(48, true))
    await expect(page.getByRole('alert')).toContainText('dimensions')
    await expect(roi).toBeDisabled()
    await mask.setInputFiles(grayscale(64, true))
    await expect(roi).toBeEnabled()
    await expect(page.locator('.score-header')).toHaveCount(0)
    await roi.click()
    await page.locator('.exp-model').first().click()
    await button('Run Prediction').click()
    await expect(page.locator('.score-header')).toContainText('B1')
    await expect(page.locator('.scan-heading')).toContainText('28 × 21')
    await button('Remove mask').click()
    await expect(page.locator('.score-header')).toHaveCount(0)
    await expect(roi).toBeDisabled()
    await expect(button('Run Prediction')).toBeDisabled()
    await file.setInputFiles(grayscale(72))
    await expect(page.locator('.scan-heading')).toContainText('72 × 64')
    await button('Remove MRI').click()
    await expect(page.locator('.scan-frame')).toHaveCount(0)
  })
})
