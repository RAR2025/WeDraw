import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'

const host = process.env.TEST_AUTH_EMULATOR_HOST
test.skip(
  !host || !process.env.TEST_DATABASE_URL,
  'Requires the local Auth emulator and a migrated test database',
)

test('registers, persists sign-in, signs out, and resets a password', async ({
  page,
  request,
}, testInfo) => {
  const email = 'browser-' + randomUUID() + '@example.test'
  const password = randomUUID()
  const newPassword = randomUUID()
  await page.setViewportSize({ width: 375, height: 850 })
  await page.goto('/workspace')
  await expect(page).toHaveURL(/\/login$/)
  await expect(
    page.getByRole('heading', { name: 'Sign in to CollabDraw' }),
  ).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('login-375.png') })

  await page.getByRole('link', { name: 'Create an account' }).click()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.screenshot({ path: testInfo.outputPath('registration-1440.png') })
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('New password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Show password' }).click()
  await expect(
    page.getByLabel('New password', { exact: true }),
  ).toHaveAttribute('type', 'text')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(page.getByText(email)).toBeVisible()
  await page.reload()
  await expect(page.getByText(email)).toBeVisible()
  await page.getByRole('button', { name: 'Account menu' }).click()
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  await expect(page).toHaveURL(/\/login$/)

  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('Password', { exact: true }).fill('incorrect-password')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('email or password')
  await page.getByRole('link', { name: 'Forgot password?' }).click()
  await page.getByLabel('Email address').fill(email)
  await page.getByRole('button', { name: 'Send reset link' }).click()
  await expect(page.getByRole('status')).toContainText(
    'a password reset link is on its way',
  )

  const oob = await request.get(
    'http://' + host + '/emulator/v1/projects/demo-collabdraw/oobCodes',
  )
  expect(oob.ok()).toBe(true)
  const codes: {
    oobCodes: { email: string; oobCode: string; requestType: string }[]
  } = await oob.json()
  const code = codes.oobCodes.find(
    (item) => item.email === email && item.requestType === 'PASSWORD_RESET',
  )
  expect(Boolean(code)).toBe(true)
  await page.goto(
    '/reset-password?mode=resetPassword&oobCode=' +
      encodeURIComponent(code!.oobCode),
  )
  await page.getByLabel('New password', { exact: true }).fill(newPassword)
  await page.getByRole('button', { name: 'Update password' }).click()
  await expect(page.getByRole('status')).toContainText(
    'Your password was updated',
  )

  await page.getByRole('link', { name: 'Back to sign in' }).click()
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(newPassword)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(page.getByText(email)).toBeVisible()
})

test('signs in through the emulator Google popup', async ({ page }) => {
  const email = 'google-' + randomUUID() + '@example.test'
  await page.goto('/login')
  const opening = page.waitForEvent('popup')
  await page.getByRole('button', { name: 'Continue with Google' }).click()
  const popup = await opening
  await popup.waitForURL('**/emulator/auth/handler?**', {
    waitUntil: 'domcontentloaded',
  })
  await popup.getByRole('button', { name: 'Add new account' }).click()
  await popup.locator('#email-input').fill(email)
  await popup.locator('#display-name-input').fill('Google demo user')
  await popup.locator('#sign-in').click()
  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(page.getByText('Google demo user')).toBeVisible()
  await page.getByRole('button', { name: 'Account menu' }).click()
  await expect(page.getByRole('menu').getByText(email)).toBeVisible()
})
