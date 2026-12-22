import { FirebaseError } from 'firebase/app'

export function hasFirebaseCode(error: unknown, code: string) {
  return error instanceof FirebaseError && error.code === code
}

export function authErrorMessage(error: unknown) {
  if (!(error instanceof FirebaseError))
    return 'Something went wrong. Please try again.'

  switch (error.code) {
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/user-disabled':
      return 'The email or password could not be accepted. Check your details or reset your password.'
    case 'auth/email-already-in-use':
    case 'auth/account-exists-with-different-credential':
      return 'Try signing in with your existing method or resetting your password.'
    case 'auth/weak-password':
    case 'auth/password-does-not-meet-requirements':
      return 'Choose a stronger password that meets the project’s password requirements.'
    case 'auth/invalid-email':
      return 'Enter a valid email address.'
    case 'auth/too-many-requests':
      return 'There have been too many attempts. Wait a little, then try again.'
    case 'auth/network-request-failed':
      return 'Could not connect to the sign-in service. Check your connection and try again.'
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Google sign-in was cancelled. You can try again.'
    case 'auth/popup-blocked':
      return 'Allow pop-ups for this site to continue with Google.'
    case 'auth/expired-action-code':
    case 'auth/invalid-action-code':
      return 'This password reset link is expired or has already been used. Request a new one.'
    case 'auth/unauthorized-domain':
      if (import.meta.env.DEV && window.location.hostname === '127.0.0.1') {
        const url = new URL(window.location.href)
        url.hostname = 'localhost'
        return 'Open ' + url.origin + url.pathname + ' to continue with Google.'
      }
      return 'Google sign-in requires this hostname in Firebase Authentication’s authorized domains.'
    case 'auth/operation-not-allowed':
      return 'This sign-in method needs to be enabled in Firebase Authentication.'
    default:
      return 'Sign-in could not be completed. Please try again.'
  }
}
