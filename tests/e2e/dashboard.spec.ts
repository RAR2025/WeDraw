import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'

const host = process.env.TEST_AUTH_EMULATOR_HOST
test.skip(
  !host || !process.env.TEST_DATABASE_URL,
  'Requires the local Auth emulator and a migrated test database',
)

async function register(page: Page) {
  const email = 'dashboard-' + randomUUID() + '@example.test'
  const password = randomUUID()
  await page.goto('/register')
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('New password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(page.getByRole('heading', { name: 'Your boards' })).toBeVisible()
  return { email, password }
}

async function createBoard(page: Page, title: string) {
  await page
    .getByRole('main')
    .getByRole('button', { name: 'New board' })
    .first()
    .click()
  const dialog = page.getByRole('dialog', { name: 'Create a board' })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('Board name').fill(title)
  await dialog.getByRole('button', { name: 'Create board' }).click()
  await expect(page).toHaveURL(/\/board\/[0-9a-f-]{36}$/)
  await expect(
    page.getByRole('heading', { name: title, level: 1 }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Back to dashboard' }).first().click()
  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(
    page.locator('#my-boards').getByText(title).first(),
  ).toBeVisible()
}

function card(page: Page, section: string, title: string) {
  return page.locator(section).getByRole('article').filter({ hasText: title })
}

async function renameBoard(
  page: Page,
  section: string,
  title: string,
  nextTitle: string,
) {
  await card(page, section, title)
    .getByRole('button', { name: 'Actions for ' + title })
    .click()
  await page.getByRole('menuitem', { name: 'Rename' }).click()
  const dialog = page.getByRole('dialog', { name: 'Rename board' })
  await dialog.getByLabel('Board name').fill(nextTitle)
  await dialog.getByRole('button', { name: 'Save name' }).click()
  await expect(page.getByText('Board renamed')).toBeVisible()
  await expect(page.locator(section).getByText(nextTitle).first()).toBeVisible()
}

test('manages boards from a desktop dashboard', async ({ page }, testInfo) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  const { email } = await register(page)
  const navigation = page.getByRole('navigation', { name: 'Main navigation' })
  await expect(
    navigation.getByRole('link', { name: 'Dashboard' }),
  ).toBeVisible()
  await expect(navigation.getByRole('link', { name: 'Explore' })).toHaveCount(0)
  await expect(page.getByText('Create your first board')).toBeVisible()

  await createBoard(page, 'Sprint retro')

  const createDialog = page.getByRole('dialog', { name: 'Create a board' })
  await page
    .getByRole('main')
    .getByRole('button', { name: 'New board' })
    .first()
    .click()
  await expect(createDialog).toBeVisible()
  const dialogShot = testInfo.outputPath('create-dialog-1440.png')
  await page.screenshot({ path: dialogShot })
  await testInfo.attach('create-dialog-1440', {
    path: dialogShot,
    contentType: 'image/png',
  })
  await page.keyboard.press('Escape')
  await expect(createDialog).toBeHidden()

  await createBoard(page, 'Design review')
  await card(page, '#my-boards', 'Design review')
    .getByRole('link', { name: 'Open Design review' })
    .click()
  await expect(page).toHaveURL(/\/board\/[0-9a-f-]{36}$/)
  await expect(
    page.getByRole('heading', { name: 'Design review', level: 1 }),
  ).toBeVisible()
  const editorShot = testInfo.outputPath('editor-1440.png')
  await page.screenshot({ path: editorShot })
  await testInfo.attach('editor-1440', {
    path: editorShot,
    contentType: 'image/png',
  })
  await page.getByRole('button', { name: 'Back to dashboard' }).first().click()
  await renameBoard(page, '#my-boards', 'Sprint retro', 'Sprint retro 2')

  await card(page, '#my-boards', 'Sprint retro 2')
    .getByRole('button', { name: 'Add Sprint retro 2 to favourites' })
    .click()
  await expect(
    card(page, '#my-boards', 'Sprint retro 2').getByRole('button', {
      name: 'Remove Sprint retro 2 from favourites',
    }),
  ).toBeVisible()
  await expect(
    page.locator('#favourites').getByText('Sprint retro 2').first(),
  ).toBeVisible()

  await page.getByLabel('Search boards').fill('Sprint')
  await expect(page.locator('#search-results')).toContainText('Sprint retro 2')
  await expect(page.locator('#search-results')).not.toContainText(
    'Design review',
  )
  await page.getByRole('button', { name: 'Clear search' }).click()
  await expect(page.locator('#search-results')).toBeHidden()

  await page.getByLabel('Sort').selectOption('title')
  await expect(page.locator('#my-boards article').first()).toContainText(
    'Design review',
  )

  await card(page, '#my-boards', 'Sprint retro 2')
    .getByRole('button', { name: 'Actions for Sprint retro 2' })
    .click()
  await page.getByRole('menuitem', { name: 'Duplicate' }).click()
  await expect(page.getByText('Board duplicated')).toBeVisible()
  const copy = card(page, '#my-boards', 'Sprint retro 2 (copy)')
  await expect(copy).toBeVisible()

  await copy
    .getByRole('button', { name: 'Actions for Sprint retro 2 (copy)' })
    .click()
  await page.getByRole('menuitem', { name: 'Move to trash' }).click()
  const deleteDialog = page.getByRole('dialog', {
    name: 'Move board to trash?',
  })
  await deleteDialog.getByRole('button', { name: 'Move to trash' }).click()
  await expect(page.getByText('Board moved to trash')).toBeVisible()
  await expect(
    page.locator('#my-boards').getByText('Sprint retro 2 (copy)'),
  ).toBeHidden()

  await page.locator('aside').getByRole('link', { name: 'Trash' }).click()
  await expect(page).toHaveURL(/\/trash$/)
  await expect(page.getByRole('heading', { name: 'Trash' })).toBeVisible()
  await expect(page.getByText('Sprint retro 2 (copy)')).toBeVisible()
  const trashShot = testInfo.outputPath('trash-1440.png')
  await page.screenshot({ path: trashShot, fullPage: true })
  await testInfo.attach('trash-1440', {
    path: trashShot,
    contentType: 'image/png',
  })
  await page.getByRole('button', { name: 'Restore board' }).click()
  await expect(page.getByText('Board restored')).toBeVisible()
  await expect(page.getByText('Trash is empty')).toBeVisible()

  await page.locator('aside').getByRole('link', { name: 'Dashboard' }).click()
  await expect(
    page.locator('#my-boards').getByText('Sprint retro 2 (copy)'),
  ).toBeVisible()

  await page.getByRole('button', { name: 'Account menu' }).click()
  await expect(page.getByRole('menu').getByText(email)).toBeVisible()
  const menuShot = testInfo.outputPath('profile-menu-1440.png')
  await page.screenshot({ path: menuShot })
  await testInfo.attach('profile-menu-1440', {
    path: menuShot,
    contentType: 'image/png',
  })
  await page.getByRole('menuitem', { name: 'Account settings' }).click()
  await expect(page).toHaveURL(/\/workspace$/)
  await expect(
    page.getByRole('heading', { name: 'Account settings' }),
  ).toBeVisible()
  await page.getByRole('radio', { name: 'Dark' }).click()
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.getByRole('radio', { name: 'Light' }).click()
  await expect(page.locator('html')).not.toHaveClass(/dark/)

  await page.locator('aside').getByRole('link', { name: 'Dashboard' }).click()
  await expect(page.getByRole('heading', { name: 'Your boards' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    1440,
  )
  const light = testInfo.outputPath('dashboard-1440.png')
  await page.screenshot({ path: light, fullPage: true })
  await testInfo.attach('dashboard-1440', {
    path: light,
    contentType: 'image/png',
  })
  await page.getByRole('button', { name: 'Switch to dark theme' }).click()
  await page.waitForTimeout(250)
  const dark = testInfo.outputPath('dashboard-1440-dark.png')
  await page.screenshot({ path: dark, fullPage: true })
  await testInfo.attach('dashboard-1440-dark', {
    path: dark,
    contentType: 'image/png',
  })
  expect(errors).toEqual([])
})

test('uses the dashboard from a mobile screen', async ({ page }, testInfo) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  await page.setViewportSize({ width: 375, height: 812 })
  const { email } = await register(page)

  await page.getByRole('button', { name: 'Open navigation' }).click()
  const drawer = page.getByRole('dialog', { name: 'Navigation' })
  await expect(drawer).toBeVisible()
  await expect(drawer.getByRole('link', { name: 'Dashboard' })).toBeVisible()
  await expect(drawer.getByRole('link', { name: 'Explore' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(drawer).toBeHidden()
  await page.getByRole('button', { name: 'New board' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Create a board' })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('Board name').fill('Mobile board')
  await dialog.getByRole('button', { name: 'Create board' }).click()
  await expect(page).toHaveURL(/\/board\/[0-9a-f-]{36}$/)
  await expect(
    page.getByRole('heading', { name: 'Mobile board', level: 1 }),
  ).toBeVisible()
  await expect(
    page.getByRole('toolbar', { name: 'Canvas tools' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Back to dashboard' }).first().click()

  await renameBoard(page, '#my-boards', 'Mobile board', 'Mobile board renamed')
  await card(page, '#my-boards', 'Mobile board renamed')
    .getByRole('button', { name: 'Add Mobile board renamed to favourites' })
    .click()
  await expect(
    page.locator('#favourites').getByText('Mobile board renamed').first(),
  ).toBeVisible()

  await page
    .locator('#my-boards')
    .getByRole('link', { name: 'Open Mobile board renamed' })
    .click()
  await expect(page).toHaveURL(/\/board\/[0-9a-f-]{36}$/)
  await page.getByRole('button', { name: 'Back to dashboard' }).first().click()

  await page.getByRole('button', { name: 'Account menu' }).click()
  await expect(page.getByRole('menu').getByText(email)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toBeHidden()
  await expect(page.getByRole('button', { name: 'Account menu' })).toBeFocused()

  for (const width of [375, 320]) {
    await page.setViewportSize({ width, height: 812 })
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width)
  }
  await page.setViewportSize({ width: 375, height: 812 })
  const screenshot = testInfo.outputPath('dashboard-375.png')
  await page.screenshot({ path: screenshot, fullPage: true })
  await testInfo.attach('dashboard-375', {
    path: screenshot,
    contentType: 'image/png',
  })
  expect(errors).toEqual([])
})
