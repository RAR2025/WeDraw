import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createPrismaClient, type PrismaClient } from '../database/prisma.js'
import {
  COLLABORATION_PROTOCOL_VERSION,
  COLLAB_SOCKET_PATH,
  DURABLE_UPDATE,
} from '@wedraw/shared'
import * as encoding from 'lib0/encoding'
import pino from 'pino'
import request from 'supertest'
import WebSocket from 'ws'
import * as Y from 'yjs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  createBoardAccessEvents,
  type BoardAccessEvents,
} from '../access-events.js'
import { createApp } from '../app.js'
import { attachCollaboration } from '../collaboration/server.js'
import { createRecordingEmailService } from '../email/index.js'
import { HttpError } from '../http-error.js'
import type { VerifyToken } from '../identity/firebase.js'

const databaseUrl = process.env.TEST_DATABASE_URL
const origin = 'http://localhost:5173'
const limits = { count: 100, bytes: 1_000_000, ageMs: 60_000 }

type Control = { type: string } & Record<string, unknown>

describe.skipIf(!databaseUrl)(
  'live permission enforcement with PostgreSQL',
  () => {
    let db: PrismaClient
    let accessEvents: BoardAccessEvents
    let httpServer: Server
    let drain: () => Promise<void>
    let port: number
    let app: ReturnType<typeof createApp>
    const accounts = new Map<
      string,
      { uid: string; email: string; name: string }
    >()
    const userIds: string[] = []
    const boardIds: string[] = []
    let sequence = 0

    const verifyToken: VerifyToken = async (token) => {
      const account = accounts.get(token)
      if (!account)
        throw new HttpError(401, 'INVALID_TOKEN', 'Invalid test token.')
      return {
        uid: account.uid,
        sub: account.uid,
        email: account.email,
        name: account.name,
        aud: 'live-test',
        iss: 'live-test',
        iat: 0,
        auth_time: 0,
        exp: Math.floor(Date.now() / 1000) + 3600,
        firebase: { identities: {}, sign_in_provider: 'custom' },
      } as Awaited<ReturnType<VerifyToken>>
    }

    beforeAll(async () => {
      db = createPrismaClient(databaseUrl!)
      accessEvents = createBoardAccessEvents()
      const identity = { db, verifyToken }
      app = createApp({
        allowedOrigins: [origin],
        isReady: () => true,
        logger: pino({ level: 'silent' }),
        identity,
        sharing: {
          email: createRecordingEmailService(),
          accessEvents,
          invitationBaseUrl: origin,
          invitationTtlHours: 168,
        },
      })
      httpServer = createServer(app)
      drain = attachCollaboration(
        httpServer,
        identity,
        [origin],
        limits,
        accessEvents,
      )
      httpServer.listen(0, '127.0.0.1')
      await once(httpServer, 'listening')
      port = (httpServer.address() as AddressInfo).port
    })

    afterAll(async () => {
      if (!httpServer) return
      await drain()
      await new Promise<void>((resolve) => httpServer.close(() => resolve()))
      try {
        const boards = { boardId: { in: boardIds } }
        await db.invitation.deleteMany({ where: boards })
        await db.boardMember.deleteMany({ where: boards })
        await db.boardVersion.deleteMany({ where: boards })
        await db.boardSnapshot.deleteMany({ where: boards })
        await db.boardUpdate.deleteMany({ where: boards })
        await db.board.deleteMany({ where: { id: { in: boardIds } } })
        await db.user.deleteMany({ where: { id: { in: userIds } } })
      } finally {
        await db.$disconnect()
      }
    })

    const auth = (token: string) => ({ Authorization: 'Bearer ' + token })

    function newToken() {
      const n = ++sequence
      const token = 'live-token-' + n
      accounts.set(token, {
        uid: 'live-' + randomUUID(),
        email: `live-${n}-${randomUUID().slice(0, 8)}@example.test`,
        name: 'Live user ' + n,
      })
      return token
    }

    async function account() {
      const token = newToken()
      const response = await request(app)
        .get('/api/v1/users/me')
        .set(auth(token))
        .expect(200)
      const user = (response.body as { data: { id: string } }).data
      userIds.push(user.id)
      return { token, id: user.id }
    }

    async function createBoard(token: string) {
      const response = await request(app)
        .post('/api/v1/boards')
        .set(auth(token))
        .send({ title: 'Live board' })
        .expect(201)
      const board = (response.body as { data: { id: string } }).data
      boardIds.push(board.id)
      return board
    }

    function openSocket(options: {
      boardId: string
      token: string
      clientId: number
    }) {
      const socket = new WebSocket(
        'ws://127.0.0.1:' + port + COLLAB_SOCKET_PATH,
        { origin },
      )
      const controls: Control[] = []
      const closed = new Promise<number>((resolve) =>
        socket.once('close', (code) => resolve(code)),
      )
      socket.on('message', (data, binary) => {
        if (!binary) controls.push(JSON.parse(data.toString()) as Control)
      })
      return {
        socket,
        controls,
        closed,
        async authenticate() {
          await once(socket, 'open')
          socket.send(
            JSON.stringify({
              type: 'authenticate',
              version: COLLABORATION_PROTOCOL_VERSION,
              boardId: options.boardId,
              token: options.token,
              clientId: options.clientId,
            }),
          )
          await expect
            .poll(() => controls.find(({ type }) => type === 'ready'))
            .toBeTruthy()
          return controls.find(({ type }) => type === 'ready')!
        },
      }
    }

    function durableFrame(clientId: number) {
      const doc = new Y.Doc()
      const element = new Y.Map<unknown>()
      element.set('type', 'rectangle')
      doc.getMap('elements').set(randomUUID(), element)
      const update = Y.encodeStateAsUpdate(doc)
      doc.destroy()
      const encoder = encoding.createEncoder()
      encoding.writeVarUint(encoder, DURABLE_UPDATE)
      encoding.writeVarUint(encoder, 1)
      encoding.writeVarString(encoder, randomUUID())
      encoding.writeVarUint8Array(encoder, update)
      void clientId
      return encoding.toUint8Array(encoder)
    }

    async function closedWithin(closed: Promise<number>, limitMs: number) {
      let timer: ReturnType<typeof setTimeout> | undefined
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('Socket stayed open after access changed')),
          limitMs,
        )
      })
      try {
        return await Promise.race([closed, timeout])
      } finally {
        clearTimeout(timer)
      }
    }

    it('closes connected sockets immediately on role changes and removals', async () => {
      const owner = await account()
      const editor = await account()
      const board = await createBoard(owner.token)
      await db.boardMember.create({
        data: { boardId: board.id, userId: editor.id, role: 'EDITOR' },
      })

      const first = openSocket({
        boardId: board.id,
        token: editor.token,
        clientId: 101,
      })
      expect(await first.authenticate()).toMatchObject({ role: 'EDITOR' })
      await request(app)
        .patch('/api/v1/boards/' + board.id + '/members/' + editor.id)
        .set(auth(owner.token))
        .send({ role: 'VIEWER' })
        .expect(200)
      expect(await closedWithin(first.closed, 5000)).toBe(4003)

      const second = openSocket({
        boardId: board.id,
        token: editor.token,
        clientId: 102,
      })
      expect(await second.authenticate()).toMatchObject({ role: 'VIEWER' })
      second.socket.send(durableFrame(102))
      expect(await closedWithin(second.closed, 5000)).toBe(4003)

      await request(app)
        .patch('/api/v1/boards/' + board.id + '/members/' + editor.id)
        .set(auth(owner.token))
        .send({ role: 'EDITOR' })
        .expect(200)
      const third = openSocket({
        boardId: board.id,
        token: editor.token,
        clientId: 103,
      })
      expect(await third.authenticate()).toMatchObject({ role: 'EDITOR' })
      third.socket.send(durableFrame(103))
      await expect
        .poll(() =>
          third.controls.find(({ type }) => type === 'durable-receipt'),
        )
        .toMatchObject({ sequence: 1 })

      await request(app)
        .delete('/api/v1/boards/' + board.id + '/members/' + editor.id)
        .set(auth(owner.token))
        .expect(204)
      expect(await closedWithin(third.closed, 5000)).toBe(4003)

      const denied = openSocket({
        boardId: board.id,
        token: editor.token,
        clientId: 104,
      })
      await once(denied.socket, 'open')
      denied.socket.send(
        JSON.stringify({
          type: 'authenticate',
          version: COLLABORATION_PROTOCOL_VERSION,
          boardId: board.id,
          token: editor.token,
          clientId: 104,
        }),
      )
      expect(await closedWithin(denied.closed, 5000)).toBe(4003)
    }, 30_000)

    it('ends connected sessions when a version restore starts a new generation', async () => {
      const owner = await account()
      const board = await createBoard(owner.token)
      const socket = openSocket({
        boardId: board.id,
        token: owner.token,
        clientId: 201,
      })
      expect(await socket.authenticate()).toMatchObject({ role: 'OWNER' })
      const doc = new Y.Doc()
      doc.getMap('elements').set('one', new Y.Map())
      const state = new Uint8Array(Y.encodeStateAsUpdate(doc))
      doc.destroy()
      const version = await db.boardVersion.create({
        data: {
          boardId: board.id,
          sourceGeneration: 1,
          sourceSeq: 0,
          state,
          creatorId: owner.id,
        },
      })
      await request(app)
        .post(
          '/api/v1/boards/' + board.id + '/versions/' + version.id + '/restore',
        )
        .set(auth(owner.token))
        .expect(201)
      expect(await closedWithin(socket.closed, 5000)).toBe(4004)
    }, 30_000)
  },
)
