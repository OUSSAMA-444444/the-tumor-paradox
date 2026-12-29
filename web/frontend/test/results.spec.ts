import { expect, test } from '@playwright/test'

test.use({ reducedMotion: 'reduce' })

test('scores match the Phase 6 report for all 16 matrices', async ({ page }) => {
  await page.goto('/results')
  const scores = page.locator('.model-row b')
  const metric = page.getByLabel('Performance metric')
  for (const [split, unit, f1, accuracy] of [
    ['Independent test', 'Patients', '96.19 96.19 97.66 95.68', '95.74 95.74 97.87 95.74'],
    ['Independent test', 'Slices', '97.33 97.48 90.59 93.00', '97.42 97.58 91.44 93.54'],
    ['Cross-validation', 'Patients', '90.57 89.53 96.64 94.98', '89.78 88.71 96.77 95.16'],
    ['Cross-validation', 'Slices', '89.60 89.75 89.17 87.76', '89.57 89.78 90.39 89.24'],
  ]) {
    await page.getByRole('button', { name: split }).click()
    await page.getByRole('button', { name: unit }).click()
    await metric.selectOption('Macro F1')
    await expect(scores).toHaveText(f1.split(' ').map(x => x + '%'))
    await expect(page.locator('.model-plot .whisker')).toHaveCount(unit === 'Patients' ? 4 : 0)
    await metric.selectOption('Accuracy')
    await expect(scores).toHaveText(accuracy.split(' ').map(x => x + '%'))
    await expect(page.locator('.model-plot .whisker')).toHaveCount(0)
  }
  await expect(page.getByRole('heading', { name: 'Slice Macro F1 by fold' })).toBeVisible()
  await expect(page.getByRole('cell', { name: '66.64%' })).toBeVisible()
  await expect(page.getByText(/held-out patients/)).toHaveCount(0)
})

test('model selection, class statistics, intervals and matrix units agree', async ({ page }) => {
  await page.goto('/results')
  const selected = page.locator('.model-row[aria-pressed=true]')
  await selected.focus()
  await expect(selected.locator('.result-tip')).toHaveText(/93.07% – 100.00%/)
  await expect(selected.locator('.result-tip')).toBeVisible()
  await expect(page.getByText('[−5.02, +9.09]')).toBeVisible()
  await expect(page.locator('.score-table tbody tr').first().locator('td')).toHaveText(['17', '100.00%', '94.12%', '96.97%'])
  await page.getByLabel('Performance metric').selectOption('Macro precision')
  await expect(selected.locator('b')).toHaveText('97.44%')
  await page.getByLabel('Performance metric').selectOption('Macro recall')
  await expect(selected.locator('b')).toHaveText('98.04%')
  await page.getByRole('button', { name: /A1 Whole/ }).click()
  await expect(page.getByText(/45 of 47 correct/)).toBeVisible()
  await page.getByRole('button', { name: 'Row %' }).click()
  const cell = page.getByRole('cell', { name: /Glioma → Meningioma/ })
  await cell.hover()
  await expect(cell.locator('.result-tip')).toBeVisible()
  await expect(cell).toContainText('5.6%')
  await expect(cell).toContainText('1 of 18 (5.56%)')
})

for (const width of [320, 1280]) {
  test('development-only analyses and team at ' + width, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', err => errors.push(err.message))
    await page.setViewportSize({ width, height: 800 })
    const checkWidth = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
    await page.goto('/results')
    await click('Grad-CAM')
    await expect(page.getByText('Development only')).toBeVisible()
    await expect(page.locator('.score-table tbody tr td:first-of-type')).toHaveText(['1.68%', '1.18%', '50.76%', '64.37%'])
    await click('Enrichment')
    await page.getByLabel('Tumor class').selectOption('meningioma')
    await expect(page.getByRole('status')).toContainText('65 patients · 565 slices')
    await expect(page.locator('svg').getByText('2.296×')).toBeVisible()
    await checkWidth()
    await click('Occlusion')
    await expect(page.getByText('Development only')).toBeVisible()
    await expect(page.getByText('−0.038 pp')).toBeVisible()
    await click('A2')
    await expect(page.getByText('−0.218 pp')).toBeVisible()
    await expect(page.getByText('12 of 2,445 slice labels')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Independent test' })).toHaveCount(0)
    await checkWidth()
    await page.goto('/about')
    await expect(page.locator('main li')).toHaveText(['Oussama Touate', 'Mehdi El Alami', 'Soulama Doubie Judicail Noe', 'Zakaria Ammar'])
    await expect(page.getByText('Anas Belcaid')).toBeVisible()
    await expect(page.getByText('Brain Tumor Dataset')).toHaveAttribute('href', /figshare.com.*1512427/)
    await expect(page.getByText('View on GitHub')).toHaveAttribute('href', /OUSSAMA-444444\/the-tumor-paradox$/)
    await checkWidth()
    expect(errors).toEqual([])
  })
}
