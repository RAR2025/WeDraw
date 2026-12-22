import { initializeApp } from 'firebase/app'
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  connectAuthEmulator,
  initializeAuth,
} from 'firebase/auth'

export function createBrowserAuth() {
  const {
    VITE_FIREBASE_PROJECT_ID: projectId,
    VITE_FIREBASE_API_KEY: apiKey,
    VITE_FIREBASE_AUTH_DOMAIN: authDomain,
    VITE_FIREBASE_APP_ID: appId,
    VITE_FIREBASE_AUTH_EMULATOR_URL: emulator,
  } = import.meta.env

  if (!projectId || !apiKey || !authDomain || !appId) return null

  if (emulator) {
    const local = /^http:\/\/(localhost|127\.0\.0\.1):[0-9]{1,5}\/?$/.test(
      emulator,
    )
    if (!import.meta.env.DEV || !local || !projectId.startsWith('demo-')) {
      throw new Error(
        'The Firebase emulator requires a local demo project and Vite development mode.',
      )
    }
  }

  const auth = initializeAuth(
    initializeApp({ projectId, apiKey, authDomain, appId }),
    {
      persistence: browserLocalPersistence,
      popupRedirectResolver: browserPopupRedirectResolver,
    },
  )
  if (emulator) connectAuthEmulator(auth, emulator, { disableWarnings: true })
  return auth
}

export const browserAuth = createBrowserAuth()
