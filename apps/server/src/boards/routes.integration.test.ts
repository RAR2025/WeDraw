import { randomUUID } from 'node:crypto'
import { createPrismaClient, type PrismaClient } from '../database/prisma.js'
import {
  boardListResponseSchema,
  boardResponseSchema,
  currentUserResponseSchema,
  publicBoardListResponseSchema,
  type BoardSummary,
} from '@wedraw/shared'
import pino from 'pino'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../app.js'
import { createFirebaseVerifier } from '../identity/firebase.js'

const databaseUrl = process.env.TEST_DATABASE_URL
const emulator = process.env.TEST_AUTH_EMULATOR_HOST
const projectId = 'demo-wedraw'
const uids: string[] = []
const userIds: string[] = []
const boardIds: string[] = []
const previousHost = process.env.FIREBASE_AUTH_EMULATOR_HOST

describe.skipIf(!databaseUrl || !emulator)(
  'boards REST API with Firebase and PostgreSQL',
  () => {
    let db: PrismaClient
    let server: ReturnType<typeof createApp>

    beforeAll(() => {
      if (!/^(127\.0\.0\.1|localhost):\d+$/.test(emulator ?? '')) {
        throw new Error('Board integration requires the local Auth emulator.')
      }
      process.env.FIREBASE_AUTH_EMULATOR_HOST = emulator
      db = createPrismaClient(databaseUrl!)
      server = createApp({
        allowedOrigins: [],
        isReady: () => true,
        logger: pino({ level: 'silent' }),
        identity: { db, verifyToken: createFirebaseVerifier(projectId) },
      })
    })

    afterAll(async () => {
      try {
        if (db) {
          const boards = { boardId: { in: boardIds } }
          await db.boardFavourite.deleteMany({ where: boards })
          await db.comment.deleteMany({ where: boards })
          await db.boardVersion.deleteMany({ where: boards })
          await db.boardSnapshot.deleteMany({ where: boards })
          await db.boardUpdate.deleteMany({ where: boards })
          await db.boardMember.deleteMany({ where: boards })
          await db.board.deleteMany({ where: { id: { in: boardIds } } })
          await db.user.deleteMany({ where: { id: { in: userIds } } })
          await db.$disconnect()
        }
      } finally {
        if (previousHost === undefined)
          delete process.env.FIREBASE_AUTH_EMULATOR_HOST
        else process.env.FIREBASE_AUTH_EMULATOR_HOST = previousHost
      }
    })

    async function register() {
      const email = 'boards-' + randomUUID() + '@example.test'
      const password = randomUUID()
      const response = await fetch(
        'http://' +
          emulator +
          '/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password, returnSecureToken: true }),
        },
      )
      if (!response.ok)
        throw new Error('Emulator registration failed: ' + response.status)
      const result: { localId: string; idToken: string } = await response.json()
      uids.push(result.localId)
      return result.idToken
    }

    async function account() {
      const token = await register()
      const response = await request(server)
        .get('/api/v1/users/me')
        .set('Authorization', 'Bearer ' + token)
        .expect(200)
      const user = currentUserResponseSchema.parse(response.body).data
      userIds.push(user.id)
      return { token, id: user.id }
    }

    const auth = (token: string) => ({ Authorization: 'Bearer ' + token })

    async function createBoard(token: string, title: string) {
      const response = await request(server)
        .post('/api/v1/boards')
        .set(auth(token))
        .send({ title })
        .expect(201)
      const board = boardResponseSchema.parse(response.body).data
      boardIds.push(board.id)
      return board
    }

    async function listBoards(
      token: string,
      query: Record<string, string | number> = {},
    ) {
      const response = await request(server)
        .get('/api/v1/boards')
        .query(query)
        .set(auth(token))
        .expect(200)
      return boardListResponseSchema.parse(response.body).data
    }

    it('requires authentication', async () => {
      await request(server).get('/api/v1/boards').expect(401)
      await request(server)
        .post('/api/v1/boards')
        .send({ title: 'Anonymous' })
        .expect(401)
    })

    it('creates owned boards atomically and returns metadata', async () => {
      const owner = await account()
      const board = await createBoard(owner.token, '  Product discovery  ')
      expect(board).toMatchObject({
        title: 'Product discovery',
        role: 'OWNER',
        isOwner: true,
        isFavourite: false,
        deletedAt: null,
        owner: { id: owner.id },
      })
      await request(server)
        .post('/api/v1/boards')
        .set(auth(owner.token))
        .send({ title: '   ' })
        .expect(400)
      const listed = await listBoards(owner.token, { filter: 'owned' })
      expect(listed.items.map(({ id }) => id)).toEqual([board.id])
      expect(
        (await listBoards(owner.token, { filter: 'shared' })).items,
      ).toEqual([])
      const detail = await request(server)
        .get('/api/v1/boards/' + board.id)
        .set(auth(owner.token))
        .expect(200)
      expect(boardResponseSchema.parse(detail.body).data.id).toBe(board.id)
    })

    it('paginates, searches, and sorts boards', async () => {
      const owner = await account()
      const titles = ['Gamma notes', 'Alpha plan', 'Beta review']
      for (const title of titles) await createBoard(owner.token, title)
      const first = await listBoards(owner.token, {
        sort: 'title',
        order: 'asc',
        pageSize: 2,
        page: 1,
      })
      expect(first).toMatchObject({ total: 3, totalPages: 2, page: 1 })
      expect(first.items.map(({ title }) => title)).toEqual([
        'Alpha plan',
        'Beta review',
      ])
      const second = await listBoards(owner.token, {
        sort: 'title',
        order: 'asc',
        pageSize: 2,
        page: 2,
      })
      expect(second.items.map(({ title }) => title)).toEqual(['Gamma notes'])
      const search = await listBoards(owner.token, { search: 'BETA' })
      expect(search.items.map(({ title }) => title)).toEqual(['Beta review'])
      const created = await listBoards(owner.token, { sort: 'createdAt' })
      expect(created.items[0]?.title).toBe('Beta review')
    })

    it('enforces membership roles for every board operation', async () => {
      const owner = await account()
      const editor = await account()
      const viewer = await account()
      const outsider = await account()
      const board = await createBoard(owner.token, 'Shared board')
      await db.boardMember.createMany({
        data: [
          { boardId: board.id, userId: editor.id, role: 'EDITOR' },
          { boardId: board.id, userId: viewer.id, role: 'VIEWER' },
        ],
      })

      for (const [token, role] of [
        [editor.token, 'EDITOR'],
        [viewer.token, 'VIEWER'],
      ] as const) {
        const detail = await request(server)
          .get('/api/v1/boards/' + board.id)
          .set(auth(token))
          .expect(200)
        expect(boardResponseSchema.parse(detail.body).data.role).toBe(role)
      }
      await request(server)
        .get('/api/v1/boards/' + board.id)
        .set(auth(outsider.token))
        .expect(404)

      const shared = await listBoards(editor.token, { filter: 'shared' })
      expect(shared.items.map(({ id }) => id)).toContain(board.id)
      const owned = await listBoards(editor.token, { filter: 'owned' })
      expect(owned.items.map(({ id }) => id)).not.toContain(board.id)

      await request(server)
        .patch('/api/v1/boards/' + board.id)
        .set(auth(editor.token))
        .send({ title: 'Editor rename' })
        .expect(403)
      await request(server)
        .delete('/api/v1/boards/' + board.id)
        .set(auth(viewer.token))
        .expect(403)
      const renamed = await request(server)
        .patch('/api/v1/boards/' + board.id)
        .set(auth(owner.token))
        .send({ title: 'Owner rename' })
        .expect(200)
      expect(boardResponseSchema.parse(renamed.body).data.title).toBe(
        'Owner rename',
      )
      await request(server)
        .patch('/api/v1/boards/' + board.id)
        .set(auth(outsider.token))
        .send({ title: 'Outsider rename' })
        .expect(404)
    })

    it('opens link and public boards anonymously in view-only mode', async () => {
      const owner = await account()
      const outsider = await account()
      const board = await createBoard(owner.token, 'Open board')

      await request(server).get('/api/v1/boards/' + board.id).expect(404)
      await request(server)
        .patch('/api/v1/boards/' + board.id + '/access')
        .set(auth(outsider.token))
        .send({ access: 'LINK' })
        .expect(404)

      const link = await request(server)
        .patch('/api/v1/boards/' + board.id + '/access')
        .set(auth(owner.token))
        .send({ access: 'LINK' })
        .expect(200)
      expect(boardResponseSchema.parse(link.body).data.access).toBe('LINK')

      const anonymous = await request(server)
        .get('/api/v1/boards/' + board.id)
        .expect(200)
      expect(boardResponseSchema.parse(anonymous.body).data).toMatchObject({
        access: 'LINK',
        role: 'VIEWER',
        isMember: false,
        isOwner: false,
      })
      const signedIn = await request(server)
        .get('/api/v1/boards/' + board.id)
        .set(auth(outsider.token))
        .expect(200)
      expect(boardResponseSchema.parse(signedIn.body).data.role).toBe('VIEWER')

      let explore = await request(server)
        .get('/api/v1/public/boards')
        .query({ search: 'Open board' })
        .expect(200)
      expect(
        publicBoardListResponseSchema
          .parse(explore.body)
          .data.items.map(({ id }) => id),
      ).not.toContain(board.id)

      await request(server)
        .patch('/api/v1/boards/' + board.id + '/access')
        .set(auth(owner.token))
        .send({ access: 'PUBLIC' })
        .expect(200)
      explore = await request(server)
        .get('/api/v1/public/boards')
        .query({ search: 'Open board' })
        .expect(200)
      expect(
        publicBoardListResponseSchema
          .parse(explore.body)
          .data.items.map(({ id }) => id),
      ).toContain(board.id)

      await request(server)
        .put('/api/v1/boards/' + board.id + '/favourite')
        .set(auth(outsider.token))
        .send({ favourite: true })
        .expect(404)

      await request(server)
        .patch('/api/v1/boards/' + board.id + '/access')
        .set(auth(owner.token))
        .send({ access: 'PRIVATE' })
        .expect(200)
      await request(server).get('/api/v1/boards/' + board.id).expect(404)
    })

    it('keeps favourites specific to each user', async () => {
      const owner = await account()
      const editor = await account()
      const outsider = await account()
      const board = await createBoard(owner.token, 'Favourite board')
      await db.boardMember.create({
        data: { boardId: board.id, userId: editor.id, role: 'EDITOR' },
      })

      for (const [token, favourite] of [
        [owner.token, true],
        [editor.token, true],
      ] as const) {
        const response = await request(server)
          .put('/api/v1/boards/' + board.id + '/favourite')
          .set(auth(token))
          .send({ favourite })
          .expect(200)
        expect(boardResponseSchema.parse(response.body).data.isFavourite).toBe(
          true,
        )
      }
      expect(
        (await listBoards(owner.token, { filter: 'favourite' })).items.map(
          ({ id }) => id,
        ),
      ).toContain(board.id)

      const editorUnfavourites = await request(server)
        .put('/api/v1/boards/' + board.id + '/favourite')
        .set(auth(editor.token))
        .send({ favourite: false })
        .expect(200)
      expect(
        boardResponseSchema.parse(editorUnfavourites.body).data.isFavourite,
      ).toBe(false)
      expect(
        (await listBoards(editor.token, { filter: 'favourite' })).items,
      ).toEqual([])
      expect(
        (await listBoards(owner.token, { filter: 'favourite' })).items.map(
          ({ id }) => id,
        ),
      ).toContain(board.id)

      await request(server)
        .put('/api/v1/boards/' + board.id + '/favourite')
        .set(auth(outsider.token))
        .send({ favourite: true })
        .expect(404)
      await request(server)
        .put('/api/v1/boards/' + board.id + '/favourite')
        .set(auth(owner.token))
        .send({ favourite: 'yes' })
        .expect(400)
    })

    it('soft deletes into an owner-only trash and restores', async () => {
      const owner = await account()
      const editor = await account()
      const board = await createBoard(owner.token, 'Temporary board')
      await db.boardMember.create({
        data: { boardId: board.id, userId: editor.id, role: 'EDITOR' },
      })
      await request(server)
        .delete('/api/v1/boards/' + board.id)
        .set(auth(owner.token))
        .expect(204)
      await request(server)
        .get('/api/v1/boards/' + board.id)
        .set(auth(owner.token))
        .expect(404)
      expect(
        (await listBoards(owner.token, { filter: 'all' })).items.map(
          ({ id }) => id,
        ),
      ).not.toContain(board.id)
      const trash = await listBoards(owner.token, { filter: 'trash' })
      expect(trash.items.map(({ id }) => id)).toContain(board.id)
      expect(trash.items.find(({ id }) => id === board.id)?.deletedAt).not.toBe(
        null,
      )
      expect(
        (await listBoards(editor.token, { filter: 'trash' })).items,
      ).toEqual([])
      await request(server)
        .post('/api/v1/boards/' + board.id + '/restore')
        .set(auth(editor.token))
        .expect(404)
      await request(server)
        .post('/api/v1/boards/' + board.id + '/restore')
        .set(auth(owner.token))
        .expect(200)
      expect(
        (await listBoards(owner.token, { filter: 'all' })).items.map(
          ({ id }) => id,
        ),
      ).toContain(board.id)
      expect(
        (await listBoards(owner.token, { filter: 'trash' })).items,
      ).toEqual([])
    })

    it('duplicates board content independently without memberships', async () => {
      const owner = await account()
      const editor = await account()
      const outsider = await account()
      const source = await createBoard(owner.token, 'Original board')
      await db.boardMember.createMany({
        data: [
          { boardId: source.id, userId: editor.id, role: 'EDITOR' },
          { boardId: source.id, userId: outsider.id, role: 'VIEWER' },
        ],
      })
      await db.boardSnapshot.create({
        data: {
          boardId: source.id,
          generation: 1,
          throughSeq: 1,
          state: new Uint8Array([1, 2, 3]),
        },
      })
      await db.boardUpdate.createMany({
        data: [
          {
            boardId: source.id,
            generation: 1,
            seq: 1,
            actorId: owner.id,
            update: new Uint8Array([9, 9]),
          },
          {
            boardId: source.id,
            generation: 1,
            seq: 2,
            actorId: owner.id,
            update: new Uint8Array([7]),
          },
        ],
      })
      await db.board.update({
        where: { id: source.id },
        data: { headSeq: 2 },
      })

      const response = await request(server)
        .post('/api/v1/boards/' + source.id + '/duplicate')
        .set(auth(editor.token))
        .expect(201)
      const copy: BoardSummary = boardResponseSchema.parse(response.body).data
      boardIds.push(copy.id)
      expect(copy.id).not.toBe(source.id)
      expect(copy).toMatchObject({
        title: 'Original board (copy)',
        role: 'OWNER',
        isOwner: true,
        owner: { id: editor.id },
      })
      expect(await db.boardMember.count({ where: { boardId: copy.id } })).toBe(
        0,
      )
      const copiedSnapshot = await db.boardSnapshot.findUniqueOrThrow({
        where: { boardId_generation: { boardId: copy.id, generation: 1 } },
      })
      expect([...copiedSnapshot.state]).toEqual([1, 2, 3])
      const copiedUpdates = await db.boardUpdate.findMany({
        where: { boardId: copy.id },
        orderBy: { seq: 'asc' },
      })
      expect(copiedUpdates.map(({ update }) => [...update])).toEqual([
        [9, 9],
        [7],
      ])
      await db.boardSnapshot.update({
        where: { boardId_generation: { boardId: copy.id, generation: 1 } },
        data: { state: new Uint8Array([4, 5, 6]) },
      })
      const originalSnapshot = await db.boardSnapshot.findUniqueOrThrow({
        where: { boardId_generation: { boardId: source.id, generation: 1 } },
      })
      expect([...originalSnapshot.state]).toEqual([1, 2, 3])

      await request(server)
        .post('/api/v1/boards/' + source.id + '/duplicate')
        .set(auth((await account()).token))
        .expect(404)
    })
  },
)
