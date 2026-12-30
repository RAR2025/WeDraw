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

test('keeps the authentication header focused on the home link', async ({
  page,
}) => {
  for (const path of ['/login', '/signup']) {
    await page.goto(path)
    const header = page.getByRole('banner')
    await expect(header.getByRole('link', { name: 'WeDraw' })).toBeVisible()
    await expect(header.getByRole('link', { name: 'Explore' })).toHaveCount(0)
    await expect(header.getByRole('link', { name: 'API status' })).toHaveCount(
      0,
    )
  }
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
  const themeButton = header.getByRole('button', { name: /Switch to .* theme/ })
  const signUp = header.getByRole('button', { name: 'Sign up' })
  await expect(
    header.getByRole('button', { name: 'Export drawing' }),
  ).toHaveCount(0)
  await expect(header.getByRole('button', { name: 'Login' })).toBeVisible()
  await expect(signUp).toBeVisible()
  await expect(wordmark).toBeVisible()
  const brand = await wordmark.boundingBox()
  const actions = await themeButton.boundingBox()
  const signUpBox = await signUp.boundingBox()
  if (!brand || !actions || !signUpBox)
    throw new Error('Guest toolbar is missing')
  expect(brand.x + brand.width).toBeLessThan(actions.x)
  expect(signUpBox.x + signUpBox.width).toBeLessThanOrEqual(320)

  const menu = header.getByRole('button', { name: 'Local drawing menu' })
  await menu.focus()
  await page.keyboard.press('Enter')
  const drawingMenu = page.getByRole('menu')
  await expect(drawingMenu).toBeVisible()
  await expect(
    drawingMenu.getByRole('menuitem', { name: /Login|Sign up/ }),
  ).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(menu).toBeFocused()
  await expect(drawingMenu).toHaveCount(0)
  await page.keyboard.press('Enter')
  await drawingMenu.getByRole('menuitem', { name: 'Export drawing…' }).click()
  await expect(
    page.getByRole('dialog', { name: 'Export drawing' }),
  ).toBeVisible()
})

test('formats text and sticky notes while typing and restores text formatting', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  const canvas = page.getByRole('region', { name: 'Canvas viewport' })
  await expect(canvas).toBeVisible()
  const properties = page.getByRole('complementary', { name: 'Properties' })
  const box = await canvas.boundingBox()
  if (!box) throw new Error('Guest canvas is missing')

  for (const [tool, label, y] of [
    ['Text tool', 'Text element', 240],
    ['Sticky note tool', 'Sticky note text', 420],
  ] as const) {
    await page.getByRole('button', { name: tool }).click()
    await page.mouse.click(box.x + 300, box.y + y)
    const field = page.getByRole('textbox', { name: label })
    await field.fill('Formatted canvas text')
    for (const name of ['Bold', 'Italic', 'Underline', 'Highlight']) {
      const toggle = properties.getByRole('button', { name, exact: true })
      await toggle.click()
      await expect(toggle).toHaveAttribute('aria-pressed', 'true')
      await expect(field).toBeFocused()
    }
    await expect(field).toHaveCSS('font-weight', '700')
    await expect(field).toHaveCSS('font-style', 'italic')
    await expect(field).toHaveCSS('text-decoration-line', 'underline')
    await expect(field).toHaveCSS('background-color', 'rgb(253, 230, 138)')
    await field.press('Control+Enter')
    await expect(field).toHaveCount(0)
  }

  await expect(page.locator('.sr-only[role="status"]')).toHaveText(
    'Saved locally',
  )
  await page.reload()
  await expect(page.locator('[data-metric="element-count"]')).toContainText(
    '2 elements',
  )
  await page.getByRole('button', { name: 'Reset viewport' }).click()
  await page.mouse.click(box.x + 340, box.y + 252)
  for (const name of ['Bold', 'Italic', 'Underline', 'Highlight']) {
    await expect(
      properties.getByRole('button', { name, exact: true }),
    ).toHaveAttribute('aria-pressed', 'true')
  }
})

test('outlines individual elements after marquee and Shift selection', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/')
  const canvas = page.getByRole('region', { name: 'Canvas viewport' })
  const overlay = canvas.locator('canvas').last()
  const box = await canvas.boundingBox()
  if (!box) throw new Error('Guest canvas is missing')
  const { x: originX, y: originY } = box

  async function drag(
    startX: number,
    startY: number,
    endX: number,
    endY: number,
  ) {
    await page.mouse.move(originX + startX, originY + startY)
    await page.mouse.down()
    await page.mouse.move(originX + endX, originY + endY, { steps: 6 })
    await page.mouse.up()
  }

  async function hasBlueOutline(x: number, y: number) {
    return overlay.evaluate(
      (element, point) => {
        const layer = element as HTMLCanvasElement
        const scale = layer.width / layer.getBoundingClientRect().width
        const pixels = layer
          .getContext('2d')!
          .getImageData(
            Math.round(point.x * scale) - 2,
            Math.round(point.y * scale) - 2,
            5,
            5,
          ).data
        for (let index = 0; index < pixels.length; index += 4) {
          if (
            pixels[index] === 37 &&
            pixels[index + 1] === 99 &&
            pixels[index + 2] === 235 &&
            (pixels[index + 3] ?? 0) > 200
          ) {
            return true
          }
        }
        return false
      },
      { x, y },
    )
  }

  for (const [x, y] of [
    [120, 160],
    [300, 310],
  ] as const) {
    await page.getByRole('button', { name: 'Rectangle tool' }).click()
    await drag(x, y, x + 80, y + 60)
  }

  await drag(100, 145, 405, 390)
  const count = page.locator('[data-metric="selected-count"]')
  await expect(count).toHaveText('2 selected')
  await expect.poll(() => hasBlueOutline(160, 220)).toBe(true)
  await expect.poll(() => hasBlueOutline(340, 310)).toBe(true)

  await page.keyboard.press('Escape')
  await expect(count).toHaveCount(0)
  await expect.poll(() => hasBlueOutline(160, 220)).toBe(false)
  await page.mouse.click(box.x + 160, box.y + 190)
  await page.keyboard.down('Shift')
  await page.mouse.click(box.x + 340, box.y + 340)
  await page.keyboard.up('Shift')
  await expect(count).toHaveText('2 selected')
  await expect.poll(() => hasBlueOutline(160, 220)).toBe(true)
  await expect.poll(() => hasBlueOutline(340, 310)).toBe(true)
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
