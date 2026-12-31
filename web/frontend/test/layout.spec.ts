import { expect, test } from '@playwright/test'

for (const [width, height] of [[1440, 900], [1280, 720], [1024, 600], [768, 1024], [390, 844], [320, 568], [844, 390], [568, 320]]) {
  test(`navigation and layout at ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text())
    })
    await page.goto('/')
    await page.evaluate(() => document.fonts.ready)
    await page.locator('.anatomy').evaluate((img: HTMLImageElement) => img.decode())
    const title = page.getByRole('heading', { level: 1 })
    await expect(title).toHaveText('The Tumor Paradox')
    await expect(page.getByLabel('GitHub repository')).toHaveAttribute('href', 'https://github.com/OUSSAMA-444444/the-tumor-paradox')
    const explore = page.getByText('Scroll to explore')
    await expect(explore).toBeInViewport({ ratio: 1 })
    await expect(page.getByRole('link', { name: 'Try the guided demo' })).toBeInViewport({ ratio: 1 })
    const subtitle = await page.locator('.title-block').boundingBox()
    expect(subtitle!.y + subtitle!.height).toBeLessThan((await explore.boundingBox())!.y)
    await explore.click()
    await expect(page.locator('#study-title')).toBeInViewport()
    await expect(page.locator('header')).toHaveClass(/solid/)

    const menu = page.getByRole('button', { name: 'Open menu' })
    if (width <= 920) {
      await menu.click()
      await page.keyboard.press('Escape')
      await expect(menu).toBeFocused()
    }
    for (const name of ['MRI Lab', 'Models', 'Experiments', 'Results', 'About', 'Home']) {
      if (width <= 920) await menu.click()
      const link = page.getByRole('navigation').getByText(name, { exact: true })
      await link.click()
      if (width <= 920) await expect(menu).toHaveAttribute('aria-expanded', 'false')
      await expect(page.locator('nav [aria-current=page]')).toHaveText(name)
      await expect(title).toBeVisible()
      await expect(page.locator('main')).toBeFocused()
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    }
    expect(errors).toEqual([])
  })
}

test('reduced motion and direct route entry', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/experiments')
  await expect(page.getByText(/cannot determine whether a tumor is present/)).toBeVisible()
  await page.getByRole('link', { name: 'Home', exact: true }).click()
  await expect(page.locator('.explore svg')).toHaveCSS('animation-name', 'none')
  await expect(page.locator('html')).toHaveCSS('scroll-behavior', 'auto')
  await page.goto('/unknown')
  await page.getByRole('link', { name: 'Back home' }).click()
  await expect(page).toHaveTitle('The Tumor Paradox')
})
