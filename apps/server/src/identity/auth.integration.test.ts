import { randomUUID } from 'node:crypto'
import { createPrismaClient, type PrismaClient } from '../database/prisma.js'
import { currentUserResponseSchema } from '@wedraw/shared'
import express from 'express'
import pino from 'pino'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../app.js'
import { requireBoardRole } from '../boards/authorization.js'
import { authenticate } from './authentication.js'
import { createFirebaseVerifier } from './firebase.js'

const databaseUrl = process.env.TEST_DATABASE_URL
const emulator = process.env.TEST_AUTH_EMULATOR_HOST
const projectId = 'demo-wedraw'
const uids: string[] = []
const boards: string[] = []
const previousHost = process.env.FIREBASE_AUTH_EMULATOR_HOST

async function register() {
  const email = 'integration-' + randomUUID() + '@example.test'
  const password = randomUUID()
  const response = await fetch(
    'http://' +
      emulator +
      '/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        password,
        returnSecureToken: true,
      }),
    },
  )
  if (!response.ok)
    throw new Error('Emulator registration failed: ' + response.status)
  const result: { localId: string; idToken: string } = await response.json()
  uids.push(result.localId)
  return { uid: result.localId, token: result.idToken, email, password }
}

describe.skipIf(!databaseUrl || !emulator)(
  'Firebase and PostgreSQL identity integration',
  () => {
    let db: PrismaClient
    let server: ReturnType<typeof createApp>
    let verifyToken: ReturnType<typeof createFirebaseVerifier>

    beforeAll(() => {
      if (!/^(127\.0\.0\.1|localhost):\d+$/.test(emulator ?? '')) {
        throw new Error(
          'Auth integration requires the local Firebase Auth emulator.',
        )
      }
      process.env.FIREBASE_AUTH_EMULATOR_HOST = emulator
      db = createPrismaClient(databaseUrl!)
      verifyToken = createFirebaseVerifier(projectId)
      server = createApp({
        allowedOrigins: [],
        isReady: () => true,
        logger: pino({ level: 'silent' }),
        identity: { db, verifyToken },
      })
    })

    afterAll(async () => {
      try {
        if (db) {
          await db.boardMember.deleteMany({
            where: { boardId: { in: boards } },
          })
          await db.board.deleteMany({ where: { id: { in: boards } } })
          await db.user.deleteMany({ where: { firebaseUid: { in: uids } } })
          await db.$disconnect()
        }
      } finally {
        if (previousHost === undefined)
          delete process.env.FIREBASE_AUTH_EMULATOR_HOST
        else process.env.FIREBASE_AUTH_EMULATOR_HOST = previousHost
      }
    })

    it('denies missing and invalid credentials', async () => {
      await request(server).get('/api/v1/users/me').expect(401)
      await request(server)
        .get('/api/v1/users/me')
        .set('Authorization', 'Bearer invalid-token')
        .expect(401)
    })

    it('bootstraps exactly one row for concurrent requests and ignores client-supplied IDs', async () => {
      const account = await register()
      const other = await db.user.create({
        data: { firebaseUid: 'integration:' + randomUUID() },
      })
      uids.push(other.firebaseUid)
      const replies = await Promise.all(
        Array.from({ length: 5 }, () =>
          request(server)
            .get('/api/v1/users/me')
            .query({ userId: other.id })
            .set('X-User-Id', other.id)
            .set('Authorization', 'Bearer ' + account.token)
            .expect(200),
        ),
      )
      const profiles = replies.map(
        ({ body }) => currentUserResponseSchema.parse(body).data,
      )
      expect(new Set(profiles.map(({ id }) => id)).size).toBe(1)
      expect(profiles[0]).toMatchObject({ email: account.email })
      expect(profiles[0]?.id).not.toBe(other.id)
      expect(await db.user.count({ where: { firebaseUid: account.uid } })).toBe(
        1,
      )

      const updatedResponse = await fetch(
        'http://' +
          emulator +
          '/identitytoolkit.googleapis.com/v1/accounts:update?key=demo-key',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idToken: account.token,
            displayName: 'Updated profile',
            returnSecureToken: true,
          }),
        },
      )
      expect(updatedResponse.ok).toBe(true)
      const signIn = await fetch(
        'http://' +
          emulator +
          '/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: account.email,
            password: account.password,
            returnSecureToken: true,
          }),
        },
      )
      expect(signIn.ok).toBe(true)
      const updated: { idToken: string } = await signIn.json()
      const profile = await request(server)
        .get('/api/v1/users/me')
        .set('Authorization', 'Bearer ' + updated.idToken)
        .expect(200)
      expect(currentUserResponseSchema.parse(profile.body).data).toMatchObject({
        id: profiles[0]?.id,
        displayName: 'Updated profile',
      })
    })

    it('authorizes owner and editor access with server-side membership and excludes deleted boards', async () => {
      const [owner, editor, viewer, outsider] = await Promise.all([
        register(),
        register(),
        register(),
        register(),
      ])
      const users = await Promise.all(
        [owner, editor, viewer].map(({ uid }) =>
          db.user.create({ data: { firebaseUid: uid } }),
        ),
      )
      const board = await db.board.create({
        data: { title: 'Authorization fixture', ownerId: users[0]!.id },
      })
      boards.push(board.id)
      await db.boardMember.createMany({
        data: [
          { boardId: board.id, userId: users[1]!.id, role: 'EDITOR' },
          { boardId: board.id, userId: users[2]!.id, role: 'VIEWER' },
        ],
      })
      const app = express()
      app.get(
        '/boards/:boardId',
        authenticate({ db, verifyToken }),
        requireBoardRole(db, 'OWNER', 'EDITOR'),
        (_req, res) => res.sendStatus(204),
      )
      app.use(
        (
          error: { status?: number },
          _req: express.Request,
          res: express.Response,
          next: express.NextFunction,
        ) => {
          if (res.headersSent) return next(error)
          res.sendStatus(error.status ?? 500)
        },
      )
      for (const [account, status] of [
        [owner, 204],
        [editor, 204],
        [viewer, 403],
        [outsider, 404],
      ] as const) {
        await request(app)
          .get('/boards/' + board.id)
          .set('Authorization', 'Bearer ' + account.token)
          .expect(status)
      }
      await db.board.update({
        where: { id: board.id },
        data: { deletedAt: new Date() },
      })
      await request(app)
        .get('/boards/' + board.id)
        .set('Authorization', 'Bearer ' + owner.token)
        .expect(404)
    })
  },
)
