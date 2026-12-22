import { applicationDefault, initializeApp } from 'firebase-admin/app'
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth'
import { HttpError } from '../http-error.js'

export type VerifyToken = (token: string) => Promise<DecodedIdToken>

const invalidTokenCodes = new Set([
  'auth/argument-error',
  'auth/invalid-argument',
  'auth/invalid-id-token',
  'auth/id-token-expired',
  'auth/id-token-revoked',
  'auth/user-disabled',
  'auth/user-not-found',
])

export function createFirebaseVerifier(projectId: string): VerifyToken {
  const app = initializeApp(
    process.env.FIREBASE_AUTH_EMULATOR_HOST
      ? { projectId }
      : { projectId, credential: applicationDefault() },
    'collabdraw-auth',
  )
  const firebase = getAuth(app)

  return async (token) => {
    try {
      return await firebase.verifyIdToken(token, true)
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        typeof error.code === 'string' &&
        invalidTokenCodes.has(error.code)
      ) {
        throw new HttpError(
          401,
          'INVALID_TOKEN',
          'Your session is invalid or expired. Sign in again.',
        )
      }
      throw new HttpError(
        503,
        'IDENTITY_UNAVAILABLE',
        'The identity service is temporarily unavailable.',
      )
    }
  }
}
