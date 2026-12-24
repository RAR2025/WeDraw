import type { PrismaClient } from '../database/prisma.js'
import type { CurrentUser } from '@wedraw/shared'
import type { RequestHandler, Response } from 'express'
import { HttpError } from '../http-error.js'
import type { VerifyToken } from './firebase.js'

export type IdentityOptions = { db: PrismaClient; verifyToken: VerifyToken }

function readBearer(value: string | undefined) {
  return value?.match(/^Bearer ([A-Za-z0-9._-]{1,8192})$/i)?.[1]
}

function profileField(value: unknown, limit: number) {
  return typeof value === 'string' ? value.trim().slice(0, limit) || null : null
}

export async function resolveIdentity(
  identity: IdentityOptions,
  token: string,
) {
  const claims = await identity.verifyToken(token)
  if (
    !claims.uid ||
    claims.uid.length > 128 ||
    claims.uid.startsWith('seed:')
  ) {
    throw new HttpError(
      401,
      'INVALID_TOKEN',
      'This account cannot be used to sign in.',
    )
  }

  const profile = {
    email: profileField(claims.email, 320),
    displayName: profileField(claims.name, 160),
  }
  const user: CurrentUser = await identity.db.user.upsert({
    where: { firebaseUid: claims.uid },
    create: { firebaseUid: claims.uid, ...profile },
    update: profile,
    select: { id: true, email: true, displayName: true },
  })
  return { user, expiresAt: claims.exp * 1000 }
}

export function authenticate(
  identity: IdentityOptions | undefined,
): RequestHandler {
  return async (req, res, next) => {
    const token = readBearer(req.headers.authorization)
    if (!token) {
      res.set('WWW-Authenticate', 'Bearer')
      throw new HttpError(401, 'AUTH_REQUIRED', 'Sign in to continue.')
    }
    if (!identity) {
      throw new HttpError(
        503,
        'AUTH_UNCONFIGURED',
        'Authentication is unavailable.',
      )
    }

    const { user } = await resolveIdentity(identity, token)
    res.locals.currentUser = user
    next()
  }
}

export function optionalAuthenticate(
  identity: IdentityOptions | undefined,
): RequestHandler {
  return async (req, res, next) => {
    const token = readBearer(req.headers.authorization)
    if (!token || !identity) return next()
    try {
      const { user } = await resolveIdentity(identity, token)
      res.locals.currentUser = user
    } catch {
      // Anonymous read access: an invalid token behaves like no token.
    }
    next()
  }
}

export function getCurrentUser(res: Response): CurrentUser {
  const user: CurrentUser | undefined = res.locals.currentUser
  if (!user) throw new HttpError(401, 'AUTH_REQUIRED', 'Sign in to continue.')
  return user
}
