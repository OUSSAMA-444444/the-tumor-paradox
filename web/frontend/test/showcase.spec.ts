import { expect, test } from '@playwright/test'

for (const width of [390, 1280]) {
  test('public deep links and recorded experiment at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    const errors: string[] = []
    page.on('pageerror', e => errors.push(e.message))
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text().slice(0, 180))
    })
    page.on('request', request => {
      if (new URL(request.url()).pathname.startsWith('/api/')) errors.push(request.url())
    })
    for (const path of ['/', '/mri-lab', '/models', '/about', '/results', '/experiments']) {
      const response = await page.goto(path)
      expect(response?.headers()['content-security-policy']).toContain("connect-src 'self'")
      await expect(page.locator('h1')).toBeVisible()
      if (path === '/') await expect(page.locator('.stage')).toHaveAttribute('data-live', 'true', { timeout: 15000 })
      if (path === '/mri-lab') await expect(page.getByText(/Illustration only/)).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    }
    await expect(page.getByText(/Recorded experiment/)).toBeVisible()
    await expect(page.locator('input[type=file]')).toHaveCount(0)
    await page.getByRole('button', {name: 'A2'}).click()
    await expect(page.getByRole('heading', { name: 'Masking results A2' })).toBeVisible()
    expect(errors).toEqual([])
  })
}
