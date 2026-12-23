import { expect, test } from '@playwright/test'

test('loads live backend status and supports keyboard refresh on a narrow screen', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 320, height: 640 })
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  const firstCheck = page.waitForResponse('**/api/health')
  await page.goto('/status')
  expect((await firstCheck).ok()).toBe(true)
  await expect(page.getByRole('status')).toHaveText('API connected')
  const checkAgain = page.getByRole('button', { name: 'Check again' })
  for (let press = 0; press < 10; press += 1) {
    if (
      await checkAgain.evaluate((element) => element === document.activeElement)
    )
      break
    await page.keyboard.press('Tab')
  }
  await expect(checkAgain).toBeFocused()
  const secondCheck = page.waitForResponse('**/api/health')
  await page.keyboard.press('Enter')
  expect((await secondCheck).ok()).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  )
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width)
    const screenshot = testInfo.outputPath('health-' + width + '.png')
    await page.screenshot({ path: screenshot, fullPage: true })
    await testInfo.attach('health-' + width, {
      path: screenshot,
      contentType: 'image/png',
    })
  }
  expect(errors).toEqual([])
})

test('reports an unavailable API and recovers on retry', async ({ page }) => {
  await page.route('**/api/health', (route) => route.fulfill({ status: 503 }))
  await page.goto('/status')
  await expect(page.getByRole('status')).toHaveText('API unavailable')
  await page.unroute('**/api/health')
  await page.getByRole('button', { name: 'Check again' }).click()
  await expect(page.getByRole('status')).toHaveText('API connected')
})
