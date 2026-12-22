import { defineConfig } from '@playwright/test'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../', import.meta.url))

const authHost = process.env.TEST_AUTH_EMULATOR_HOST
const databaseUrl = process.env.TEST_DATABASE_URL
const authEnabled = Boolean(authHost && databaseUrl)

export default defineConfig({
  testDir: '.',
  use: {
    baseURL: 'http://127.0.0.1:4175',
    browserName: 'chromium',
    reducedMotion: 'reduce',
    ...(process.env.PLAYWRIGHT_CHANNEL
      ? { channel: process.env.PLAYWRIGHT_CHANNEL }
      : {}),
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      cwd: root,
      command: 'pnpm --filter @collabdraw/server exec tsx src/index.ts',
      url: 'http://127.0.0.1:3101/api/ready',
      env: {
        PORT: '3101',
        HOST: '127.0.0.1',
        LOG_LEVEL: 'warn',
        NODE_ENV: 'test',
        SNAPSHOT_UPDATE_COUNT: '3',
        CORS_ORIGINS: 'http://127.0.0.1:4175',
        APP_WEB_URL: 'http://127.0.0.1:4175',
        EMAIL_PROVIDER: 'disabled',
        DATABASE_URL: authEnabled ? databaseUrl! : '',
        FIREBASE_PROJECT_ID: authEnabled ? 'demo-collabdraw' : '',
        FIREBASE_AUTH_EMULATOR_HOST: authEnabled ? authHost! : '',
      },
    },
    {
      cwd: root,
      command: 'pnpm --filter @collabdraw/web dev --host 127.0.0.1 --port 4175',
      url: 'http://127.0.0.1:4175/',
      env: {
        API_PROXY_TARGET: 'http://127.0.0.1:3101',
        VITE_API_BASE_URL: '/api',
        VITE_FIREBASE_PROJECT_ID: authEnabled ? 'demo-collabdraw' : '',
        VITE_FIREBASE_API_KEY: authEnabled ? 'demo-key' : '',
        VITE_FIREBASE_AUTH_DOMAIN: authEnabled
          ? 'demo-collabdraw.firebaseapp.com'
          : '',
        VITE_FIREBASE_APP_ID: authEnabled ? 'demo-app' : '',
        VITE_FIREBASE_AUTH_EMULATOR_URL: authEnabled
          ? 'http://' + authHost
          : '',
      },
    },
  ],
})
