import { randomUUID } from 'node:crypto'
import { expect, test, type Locator, type Page } from '@playwright/test'

const host = process.env.TEST_AUTH_EMULATOR_HOST
test.skip(
  !host || !process.env.TEST_DATABASE_URL,
  'Requires the local Auth emulator and a migrated test database',
)

type Box = { x: number; y: number; width: number; height: number }
type Point = { x: number; y: number }

async function openBoard(page: Page) {
  const email = 'editor-' + randomUUID() + '@example.test'
  await page.goto('/register')
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('New password', { exact: true }).fill(randomUUID())
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
  await page
    .getByRole('main')
    .getByRole('button', { name: 'New board' })
    .first()
    .click()
  const dialog = page.getByRole('dialog', { name: 'Create a board' })
  await dialog.getByLabel('Board name').fill('Canvas test')
  await dialog.getByRole('button', { name: 'Create board' }).click()
  await expect(page).toHaveURL(/\/board\/[0-9a-f-]{36}$/)
  const canvas = page.getByRole('region', { name: 'Canvas viewport' })
  await expect(canvas).toBeVisible()
  return canvas
}

async function canvasBox(canvas: Locator): Promise<Box> {
  const box = await canvas.boundingBox()
  if (!box) throw new Error('Canvas is not visible')
  return box
}

function at(box: Box, x: number, y: number): Point {
  return { x: box.x + x, y: box.y + y }
}

async function drag(
  page: Page,
  from: Point,
  to: Point,
  { shift = false, steps = 12 }: { shift?: boolean; steps?: number } = {},
) {
  if (shift) await page.keyboard.down('Shift')
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps })
  await page.mouse.up()
  if (shift) await page.keyboard.up('Shift')
}

async function shiftClick(page: Page, point: Point) {
  await page.keyboard.down('Shift')
  await page.mouse.click(point.x, point.y)
  await page.keyboard.up('Shift')
}

async function metricText(page: Page, name: string) {
  return (
    (await page.locator(`[data-metric="${name}"]`).first().textContent()) ?? ''
  ).trim()
}

async function metric(page: Page, name: string) {
  const value = Number((await metricText(page, name)).replace(/[^0-9.-]/g, ''))
  expect(Number.isFinite(value)).toBe(true)
  return value
}

async function elementCount(page: Page) {
  return metric(page, 'element-count')
}

async function selectedCount(page: Page) {
  return metric(page, 'selected-count')
}

async function layerIndex(page: Page) {
  return Number((await metricText(page, 'layer')).split(' of ')[0])
}

function panel(page: Page) {
  return page.getByRole('complementary', { name: 'Properties' })
}

async function drawBox(
  page: Page,
  box: Box,
  tool: string,
  rect: { x: number; y: number; width: number; height: number },
  shift = false,
) {
  await page.getByRole('button', { name: tool + ' tool' }).click()
  await drag(
    page,
    at(box, rect.x, rect.y),
    at(box, rect.x + rect.width, rect.y + rect.height),
    { shift },
  )
}

test('draws, transforms, and undoes canvas operations', async ({
  page,
}, testInfo) => {
  const canvas = await openBoard(page)
  const box = await canvasBox(canvas)
  const properties = panel(page)

  await drawBox(page, box, 'Rectangle', {
    x: 100,
    y: 100,
    width: 200,
    height: 120,
  })
  await expect(properties.getByText('rectangle', { exact: true })).toBeVisible()
  const initial = {
    x: await metric(page, 'x'),
    y: await metric(page, 'y'),
    width: await metric(page, 'width'),
    height: await metric(page, 'height'),
  }
  expect(initial.width).toBeGreaterThan(190)
  expect(initial.height).toBeGreaterThan(110)

  await drag(page, at(box, 200, 160), at(box, 280, 200))
  expect(await metric(page, 'x')).toBeCloseTo(initial.x + 80, 0)
  expect(await metric(page, 'y')).toBeCloseTo(initial.y + 40, 0)
  const moved = {
    x: await metric(page, 'x'),
    y: await metric(page, 'y'),
    width: await metric(page, 'width'),
    height: await metric(page, 'height'),
  }

  await drag(
    page,
    at(
      box,
      moved.x + moved.width + box.width / 2,
      moved.y + moved.height + box.height / 2,
    ),
    at(
      box,
      moved.x + moved.width + box.width / 2 + 60,
      moved.y + moved.height + box.height / 2 + 40,
    ),
  )
  expect(await metric(page, 'width')).toBeCloseTo(moved.width + 60, 0)
  expect(await metric(page, 'height')).toBeCloseTo(moved.height + 40, 0)
  const resized = {
    x: await metric(page, 'x'),
    y: await metric(page, 'y'),
    width: await metric(page, 'width'),
    height: await metric(page, 'height'),
  }

  const center = at(
    box,
    resized.x + resized.width / 2 + box.width / 2,
    resized.y + resized.height / 2 + box.height / 2,
  )
  await drag(
    page,
    { x: center.x, y: center.y - resized.height / 2 - 30 },
    { x: center.x + 120, y: center.y },
  )
  const rotated = await metric(page, 'rotation')
  expect(rotated).toBeGreaterThan(80)
  expect(rotated).toBeLessThan(100)

  await page.keyboard.press('Control+z')
  expect(await metric(page, 'rotation')).toBeLessThan(1)
  await page.keyboard.press('Control+Shift+z')
  expect(await metric(page, 'rotation')).toBeGreaterThan(80)
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+z')
  expect(await metric(page, 'width')).toBeCloseTo(initial.width, 0)
  expect(await metric(page, 'x')).toBeCloseTo(initial.x, 0)

  await drawBox(
    page,
    box,
    'Rectangle',
    { x: 400, y: 100, width: 150, height: 100 },
    true,
  )
  expect(await metric(page, 'width')).toBeCloseTo(
    await metric(page, 'height'),
    0,
  )

  await drawBox(page, box, 'Ellipse', {
    x: 100,
    y: 250,
    width: -100,
    height: -100,
  })
  expect(await metric(page, 'width')).toBeGreaterThan(90)
  expect(await metric(page, 'height')).toBeGreaterThan(90)
  expect(await metric(page, 'x')).toBeCloseTo(-box.width / 2, 0)

  await drawBox(page, box, 'Diamond', {
    x: 700,
    y: 100,
    width: 100,
    height: 100,
  })
  await expect(properties.getByText('diamond', { exact: true })).toBeVisible()
  await drawBox(page, box, 'Line', { x: 700, y: 260, width: 120, height: 60 })
  await expect(properties.getByText('line', { exact: true })).toBeVisible()
  await drawBox(page, box, 'Arrow', { x: 850, y: 260, width: 120, height: 60 })
  await expect(properties.getByText('arrow', { exact: true })).toBeVisible()

  const before = await elementCount(page)
  await page.getByRole('button', { name: 'Rectangle tool' }).click()
  await page.mouse.click(at(box, 800, 500).x, at(box, 800, 500).y)
  await expect(properties.getByText('No element selected')).toBeVisible()
  expect(await elementCount(page)).toBe(before)

  await page.getByRole('button', { name: 'Rectangle tool' }).click()
  const start = at(box, 820, 300)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(start.x + 80, start.y + 60, { steps: 6 })
  await page.keyboard.press('Escape')
  await page.mouse.up()
  expect(await elementCount(page)).toBe(before)

  await page.getByRole('button', { name: 'Pen tool' }).click()
  const strokeStart = at(box, 100, 500)
  await page.mouse.move(strokeStart.x, strokeStart.y)
  await page.mouse.down()
  for (let index = 1; index <= 24; index += 1) {
    await page.mouse.move(
      strokeStart.x + index * 7,
      strokeStart.y + Math.sin(index / 2) * 30,
    )
  }
  await page.mouse.up()
  await expect(properties.getByText('freehand', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Sticky note tool' }).click()
  await page.mouse.click(at(box, 500, 500).x, at(box, 500, 500).y)
  const stickyEditor = page.getByLabel('Sticky note text')
  await expect(stickyEditor).toBeVisible()
  await page.keyboard.type('Remember the retro r')
  await expect(stickyEditor).toHaveValue('Remember the retro r')
  await expect(
    page.getByRole('button', { name: 'Rectangle tool' }),
  ).toHaveAttribute('aria-pressed', 'false')
  await page.keyboard.press('Control+Enter')
  await expect(properties.getByText('sticky', { exact: true })).toBeVisible()
  await page.mouse.dblclick(at(box, 500, 500).x, at(box, 500, 500).y)
  await expect(page.getByLabel('Sticky note text')).toHaveValue(
    'Remember the retro r',
  )
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: 'Text tool' }).click()
  await page.mouse.click(at(box, 800, 550).x, at(box, 800, 550).y)
  await page.keyboard.type('Inline text')
  await page.keyboard.press('Control+Enter')
  await expect(properties.getByText('text', { exact: true })).toBeVisible()

  const shot = testInfo.outputPath('editor-elements-1440.png')
  await page.screenshot({ path: shot })
  await testInfo.attach('editor-elements-1440', {
    path: shot,
    contentType: 'image/png',
  })

  await page.getByRole('button', { name: 'Select tool' }).click()
  await page.mouse.click(at(box, 200, 160).x, at(box, 200, 160).y)
  await expect(properties.getByText('rectangle', { exact: true })).toBeVisible()
  await properties.getByRole('button', { name: 'Fill: #fee2e2' }).click()
  await expect(
    properties.getByRole('button', { name: 'Fill: #fee2e2' }),
  ).toHaveAttribute('aria-pressed', 'true')
  await properties.getByRole('button', { name: '4 pixels' }).click()
  await expect(
    properties.getByRole('button', { name: '4 pixels' }),
  ).toHaveAttribute('aria-pressed', 'true')
  await properties.locator('#prop-opacity').focus()
  await page.keyboard.press('ArrowLeft')
  await expect(properties.getByText('90%')).toBeVisible()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Control+z')
  await expect(properties.getByText('100%')).toBeVisible()
})

test('selects, groups, copies, orders, and erases elements', async ({
  page,
}) => {
  const canvas = await openBoard(page)
  const box = await canvasBox(canvas)
  const properties = panel(page)
  await drawBox(page, box, 'Rectangle', {
    x: 100,
    y: 100,
    width: 120,
    height: 90,
  })
  await drawBox(page, box, 'Rectangle', {
    x: 300,
    y: 100,
    width: 120,
    height: 90,
  })
  await drawBox(page, box, 'Rectangle', {
    x: 100,
    y: 300,
    width: 120,
    height: 90,
  })
  expect(await elementCount(page)).toBe(3)

  await page.getByRole('button', { name: 'Select tool' }).click()
  await drag(page, at(box, 80, 80), at(box, 500, 450))
  expect(await selectedCount(page)).toBe(3)

  await page.mouse.click(at(box, 700, 550).x, at(box, 700, 550).y)
  await expect(properties.getByText('No element selected')).toBeVisible()

  await page.mouse.click(at(box, 160, 145).x, at(box, 160, 145).y)
  await shiftClick(page, at(box, 360, 145))
  expect(await selectedCount(page)).toBe(2)

  await page.keyboard.press('Control+g')
  await page.mouse.click(at(box, 700, 550).x, at(box, 700, 550).y)
  await page.mouse.click(at(box, 160, 145).x, at(box, 160, 145).y)
  expect(await selectedCount(page)).toBe(2)
  await page.keyboard.press('Control+Shift+g')
  await page.mouse.click(at(box, 700, 550).x, at(box, 700, 550).y)
  await page.mouse.click(at(box, 160, 145).x, at(box, 160, 145).y)
  expect(await selectedCount(page)).toBe(1)

  await page.keyboard.press('Control+c')
  await page.keyboard.press('Control+v')
  expect(await elementCount(page)).toBe(4)
  expect(await selectedCount(page)).toBe(1)
  await page.keyboard.press('Control+d')
  expect(await elementCount(page)).toBe(5)
  await page.keyboard.press('Control+x')
  expect(await elementCount(page)).toBe(4)

  await page.mouse.click(at(box, 360, 145).x, at(box, 360, 145).y)
  await page.keyboard.press('Delete')
  expect(await elementCount(page)).toBe(3)
  await page.keyboard.press('Control+z')
  expect(await elementCount(page)).toBe(4)

  await page.mouse.click(at(box, 360, 145).x, at(box, 360, 145).y)
  const layerBefore = await layerIndex(page)
  await properties.getByRole('button', { name: 'Bring forward' }).click()
  await expect.poll(() => layerIndex(page)).toBe(layerBefore + 1)
  await properties.getByRole('button', { name: 'Send backward' }).click()
  await expect.poll(() => layerIndex(page)).toBe(layerBefore)

  await page.getByRole('button', { name: 'Eraser tool' }).click()
  await drag(page, at(box, 140, 330), at(box, 200, 370), { steps: 4 })
  expect(await elementCount(page)).toBe(3)

  await page.getByRole('button', { name: 'Select tool' }).click()
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Delete')
  expect(await elementCount(page)).toBe(0)
  await page.keyboard.press('Control+z')
  expect(await elementCount(page)).toBe(3)
})

test('pans, zooms, and keeps world coordinates consistent', async ({
  page,
}, testInfo) => {
  const canvas = await openBoard(page)
  const box = await canvasBox(canvas)
  const properties = panel(page)

  await drawBox(page, box, 'Rectangle', {
    x: 200,
    y: 200,
    width: 120,
    height: 90,
  })
  const initialX = await metric(page, 'x')
  const initialWidth = await metric(page, 'width')

  await page.getByRole('button', { name: 'Zoom in' }).click()
  await drawBox(page, box, 'Rectangle', {
    x: 200,
    y: 400,
    width: 200,
    height: 100,
  })
  expect(await metric(page, 'width')).toBeCloseTo(160, 0)
  const zoomed = testInfo.outputPath('editor-grid-125.png')
  await page.screenshot({ path: zoomed })
  await testInfo.attach('editor-grid-125', {
    path: zoomed,
    contentType: 'image/png',
  })
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await page.getByRole('button', { name: 'Zoom in' }).click()
  const far = testInfo.outputPath('editor-grid-195.png')
  await page.screenshot({ path: far })
  await testInfo.attach('editor-grid-195', {
    path: far,
    contentType: 'image/png',
  })
  await page.getByRole('button', { name: 'Reset viewport' }).click()

  await page.getByRole('button', { name: 'Hand tool' }).click()
  await drag(page, at(box, 500, 500), at(box, 600, 500))
  await page.getByRole('button', { name: 'Select tool' }).click()
  await page.mouse.click(at(box, 360, 245).x, at(box, 360, 245).y)
  expect(await metric(page, 'x')).toBeCloseTo(initialX, 0)
  expect(await metric(page, 'width')).toBeCloseTo(initialWidth, 0)
  await expect(properties.getByText('rectangle', { exact: true })).toBeVisible()

  await page.keyboard.press('r')
  await expect(
    page.getByRole('button', { name: 'Rectangle tool' }),
  ).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('v')
  await expect(
    page.getByRole('button', { name: 'Select tool' }),
  ).toHaveAttribute('aria-pressed', 'true')
})

test('draws and edits on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  const canvas = await openBoard(page)
  const box = await canvasBox(canvas)
  const properties = panel(page)

  await drawBox(page, box, 'Rectangle', {
    x: 30,
    y: 140,
    width: 90,
    height: 80,
  })
  await expect(properties.getByText('rectangle', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Sticky note tool' }).click()
  await page.mouse.click(at(box, 70, 400).x, at(box, 70, 400).y)
  await page.keyboard.type('Mobile note')
  await page.keyboard.press('Control+Enter')
  await expect(properties.getByText('sticky', { exact: true })).toBeVisible()

  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    375,
  )
})
