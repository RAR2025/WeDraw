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

test('uses the same loaded logo on public screens and in the browser tab', async ({
  page,
}) => {
  for (const path of ['/', '/login', '/explore', '/missing-page']) {
    await page.goto(path)
    const favicon = page.locator('link[rel="icon"]')
    await expect(favicon).toHaveAttribute('href', '/wedraw-icon.png')

    const logo = page.locator('img[src="/wedraw-icon.png"]')
    await expect(logo).toBeVisible()
    await expect(logo).toHaveAttribute('alt', '')
    await expect
      .poll(() =>
        logo.evaluate((image) => (image as HTMLImageElement).naturalWidth),
      )
      .toBeGreaterThan(0)
  }
})

test('fits the guest wordmark and keeps the drawing menu keyboard accessible at 320px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/')

  const header = page.getByRole('banner')
  const wordmark = header.getByText('WeDraw', { exact: true })
  const exportButton = header.getByRole('button', { name: 'Export drawing' })
  await expect(wordmark).toBeVisible()
  const brand = await wordmark.boundingBox()
  const actions = await exportButton.boundingBox()
  if (!brand || !actions) throw new Error('Guest toolbar is missing')
  expect(brand.x + brand.width).toBeLessThan(actions.x)

  const menu = header.getByRole('button', { name: 'Local drawing menu' })
  await menu.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menu')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(menu).toBeFocused()
  await expect(page.getByRole('menu')).toHaveCount(0)
})

test('opens a local-first guest canvas and restores it after refresh', async ({
  page,
}, testInfo) => {
  const forbidden: string[] = []
  page.on('request', (request) => {
    const url = request.url()
    if (url.includes('/api/v1/boards') || url.includes('/api/v1/collaboration'))
      forbidden.push(url)
  })

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  const canvas = page.getByRole('region', { name: 'Canvas viewport' })
  await expect(canvas).toBeVisible()
  await expect(page.getByRole('button', { name: 'Login' })).toBeVisible()
  await expect(
    page.getByRole('toolbar', { name: 'Canvas tools' }),
  ).toHaveAttribute('aria-orientation', 'vertical')
  await expect(
    page.getByRole('complementary', { name: 'Properties' }),
  ).toBeVisible()
  await expect(page.getByText('Untitled', { exact: true })).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: 'Rename drawing' }),
  ).toHaveCount(0)

  await page.getByRole('button', { name: 'Rectangle tool' }).click()
  const box = await canvas.boundingBox()
  if (!box) throw new Error('Guest canvas is not visible')
  await page.mouse.move(box.x + 180, box.y + 180)
  await page.mouse.down()
  await page.mouse.move(box.x + 340, box.y + 300, { steps: 8 })
  await page.mouse.up()
  await expect(page.locator('.sr-only[role="status"]')).toHaveText(
    'Saved locally',
  )

  await page.reload()
  await expect(canvas).toBeVisible()
  await expect(page.locator('[data-metric="element-count"]')).toContainText(
    '1 element',
  )

  await page
    .getByRole('button', {
      name: 'Switch to dark theme',
    })
    .click()
  await page.reload()
  await expect(page.locator('html')).toHaveClass(/dark/)
  await expect(page.locator('[data-metric="element-count"]')).toContainText(
    '1 element',
  )

  expect(forbidden).toEqual([])
  const screenshot = testInfo.outputPath('guest-canvas-1440-dark.png')
  await page.screenshot({ path: screenshot, fullPage: true })
  await testInfo.attach('guest-canvas-1440-dark', {
    path: screenshot,
    contentType: 'image/png',
  })
})
