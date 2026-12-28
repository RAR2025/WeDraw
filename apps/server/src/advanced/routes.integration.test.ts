import { randomUUID } from 'node:crypto'
import { createPrismaClient, type PrismaClient } from '../database/prisma.js'
import {
  boardListResponseSchema,
  boardResponseSchema,
  boardVersionListResponseSchema,
  boardVersionResponseSchema,
  commentListResponseSchema,
  commentResponseSchema,
  currentUserResponseSchema,
  restoreVersionResponseSchema,
} from '@wedraw/shared'
import pino from 'pino'
import request from 'supertest'
import * as Y from 'yjs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../app.js'
import { HttpError } from '../http-error.js'
import { appendBoardUpdate } from '../boards/sequence.js'
import type { VerifyToken } from '../identity/firebase.js'
import { captureDueAutomaticVersions } from '../versions/service.js'

const databaseUrl = process.env.TEST_DATABASE_URL
const PNG_ONE_PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nWQAAAAASUVORK5CYII=',
  'base64',
)

describe.skipIf(!databaseUrl)('Phase 9 REST API with PostgreSQL', () => {
  let db: PrismaClient
  let server: ReturnType<typeof createApp>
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
      aud: 'advanced-test',
      iss: 'advanced-test',
      iat: 0,
      auth_time: 0,
      exp: Math.floor(Date.now() / 1000) + 3600,
      firebase: { identities: {}, sign_in_provider: 'custom' },
    } as Awaited<ReturnType<VerifyToken>>
  }

  beforeAll(() => {
    db = createPrismaClient(databaseUrl!)
    server = createApp({
      allowedOrigins: [],
      isReady: () => true,
      logger: pino({ level: 'silent' }),
      identity: { db, verifyToken },
    })
  })

  afterAll(async () => {
    if (!db) return
    try {
      const boards = { boardId: { in: boardIds } }
      await db.comment.updateMany({
        where: { ...boards, parentId: { not: null } },
        data: { parentId: null },
      })
      await db.comment.deleteMany({ where: boards })
      await db.boardVersion.updateMany({
        where: { ...boards, restoredFromId: { not: null } },
        data: { restoredFromId: null },
      })
      await db.boardVersion.deleteMany({ where: boards })
      await db.boardSnapshot.deleteMany({ where: boards })
      await db.boardUpdate.deleteMany({ where: boards })
      await db.boardMember.deleteMany({ where: boards })
      await db.board.deleteMany({ where: { id: { in: boardIds } } })
      await db.user.deleteMany({ where: { id: { in: userIds } } })
    } finally {
      await db.$disconnect()
    }
  })

  const auth = (token: string) => ({ Authorization: 'Bearer ' + token })

  async function account(label = 'user') {
    sequence += 1
    const token = `advanced-token-${sequence}`
    accounts.set(token, {
      uid: `advanced-${randomUUID()}`,
      email: `${label}-${sequence}-${randomUUID().slice(0, 8)}@example.test`,
      name: `${label} ${sequence}`,
    })
    const response = await request(server)
      .get('/api/v1/users/me')
      .set(auth(token))
      .expect(200)
    const user = currentUserResponseSchema.parse(response.body).data
    userIds.push(user.id)
    return { token, id: user.id, email: accounts.get(token)!.email }
  }

  async function createBoard(token: string, title = 'Advanced board') {
    const response = await request(server)
      .post('/api/v1/boards')
      .set(auth(token))
      .send({ title })
      .expect(201)
    const board = boardResponseSchema.parse(response.body).data
    boardIds.push(board.id)
    return board
  }

  async function addMember(
    boardId: string,
    userId: string,
    role: 'EDITOR' | 'VIEWER',
  ) {
    await db.boardMember.create({ data: { boardId, userId, role } })
  }

  async function seedElement(
    boardId: string,
    actorId: string,
    elementId: string,
    generation = 1,
  ) {
    const doc = new Y.Doc()
    doc.getMap('elements').set(elementId, new Y.Map())
    const bytes = Y.encodeStateAsUpdate(doc)
    doc.destroy()
    return appendBoardUpdate(db, {
      boardId,
      generation,
      actorId,
      bytes,
    })
  }

  it('manages pinned comment threads, replies, resolution, and read access', async () => {
    const owner = await account('owner')
    const editor = await account('editor')
    const viewer = await account('viewer')
    const outsider = await account('outsider')
    const board = await createBoard(owner.token, 'Comment board')
    await addMember(board.id, editor.id, 'EDITOR')
    await addMember(board.id, viewer.id, 'VIEWER')
    const elementId = randomUUID()
    const base = `/api/v1/boards/${board.id}/comments`

    await request(server)
      .post(base)
      .set(auth(viewer.token))
      .send({ body: 'Viewers cannot comment', elementId })
      .expect(403)

    const created = await request(server)
      .post(base)
      .set(auth(editor.token))
      .send({
        body: '  Please adjust this shape  ',
        elementId,
        anchorX: 120,
        anchorY: 80,
      })
      .expect(201)
    const thread = commentResponseSchema.parse(created.body).data
    expect(thread).toMatchObject({
      boardId: board.id,
      parentId: null,
      elementId,
      anchorX: 120,
      anchorY: 80,
      body: 'Please adjust this shape',
      resolvedAt: null,
      replies: [],
    })
    expect(thread.author).toMatchObject({ id: editor.id })

    const replied = await request(server)
      .post(`${base}/${thread.id}/replies`)
      .set(auth(owner.token))
      .send({ body: 'Done, take another look.' })
      .expect(201)
    expect(commentResponseSchema.parse(replied.body).data.replies).toHaveLength(
      1,
    )

    const replyId = commentResponseSchema.parse(replied.body).data.replies[0]!
      .id
    await request(server)
      .post(`${base}/${replyId}/replies`)
      .set(auth(owner.token))
      .send({ body: 'Nested reply' })
      .expect(400)
    await request(server)
      .patch(`${base}/${replyId}`)
      .set(auth(owner.token))
      .send({ resolved: true })
      .expect(400)

    const canvasComment = await request(server)
      .post(base)
      .set(auth(owner.token))
      .send({ body: 'Canvas note', anchorX: -40.5, anchorY: 310 })
      .expect(201)
    expect(commentResponseSchema.parse(canvasComment.body).data).toMatchObject({
      elementId: null,
      anchorX: -40.5,
      anchorY: 310,
    })

    await request(server)
      .post(base)
      .set(auth(owner.token))
      .send({ body: 'Missing anchor' })
      .expect(400)
    await request(server)
      .post(base)
      .set(auth(owner.token))
      .send({ body: 'Half anchor', anchorX: 1 })
      .expect(400)
    await request(server)
      .post(base)
      .set(auth(outsider.token))
      .send({ body: 'Outsider', anchorX: 1, anchorY: 2 })
      .expect(404)

    const resolved = await request(server)
      .patch(`${base}/${thread.id}`)
      .set(auth(owner.token))
      .send({ resolved: true })
      .expect(200)
    expect(
      commentResponseSchema.parse(resolved.body).data.resolvedAt,
    ).not.toBeNull()

    const reopened = await request(server)
      .patch(`${base}/${thread.id}`)
      .set(auth(editor.token))
      .send({ resolved: false })
      .expect(200)
    expect(
      commentResponseSchema.parse(reopened.body).data.resolvedAt,
    ).toBeNull()

    const listed = await request(server)
      .get(base)
      .set(auth(viewer.token))
      .expect(200)
    expect(
      commentListResponseSchema.parse(listed.body).data.items,
    ).toHaveLength(2)
    await request(server).get(base).set(auth(outsider.token)).expect(404)
    await request(server).get(base).expect(404)

    await db.board.update({
      where: { id: board.id },
      data: { access: 'PUBLIC' },
    })
    const publicList = await request(server).get(base).expect(200)
    expect(
      commentListResponseSchema.parse(publicList.body).data.items,
    ).toHaveLength(2)
  })

  it('creates, lists, previews, and restores versions with a preserved backup', async () => {
    const owner = await account('owner')
    const editor = await account('editor')
    const viewer = await account('viewer')
    const outsider = await account('outsider')
    const board = await createBoard(owner.token, 'Version history board')
    await addMember(board.id, editor.id, 'EDITOR')
    await addMember(board.id, viewer.id, 'VIEWER')
    const firstElement = randomUUID()
    await seedElement(board.id, owner.id, firstElement)

    const versionsPath = `/api/v1/boards/${board.id}/versions`
    await request(server)
      .post(versionsPath)
      .set(auth(viewer.token))
      .send({ label: 'Viewer attempt' })
      .expect(403)
    await request(server)
      .post(versionsPath)
      .set(auth(outsider.token))
      .send({ label: 'Outsider attempt' })
      .expect(404)
    await request(server)
      .post(versionsPath)
      .set(auth(owner.token))
      .send({ label: '   ' })
      .expect(400)

    const firstResponse = await request(server)
      .post(versionsPath)
      .set(auth(editor.token))
      .send({ label: '  First checkpoint  ' })
      .expect(201)
    const first = boardVersionResponseSchema.parse(firstResponse.body).data
    expect(first).toMatchObject({
      boardId: board.id,
      label: 'First checkpoint',
      kind: 'MANUAL',
      sourceGeneration: 1,
      sourceSeq: 1,
      isCurrent: true,
    })

    const secondElement = randomUUID()
    await seedElement(board.id, owner.id, secondElement)
    const secondResponse = await request(server)
      .post(versionsPath)
      .set(auth(owner.token))
      .send({ label: 'Second checkpoint' })
      .expect(201)
    const second = boardVersionResponseSchema.parse(secondResponse.body).data
    expect(second.sourceSeq).toBe(2)

    const listed = await request(server)
      .get(versionsPath)
      .set(auth(viewer.token))
      .expect(200)
    const items = boardVersionListResponseSchema.parse(listed.body).data.items
    expect(items.map((item) => item.id)).toEqual([second.id, first.id])
    expect(items[1]?.isCurrent).toBe(false)
    await request(server)
      .get(versionsPath)
      .set(auth(outsider.token))
      .expect(404)

    const preview = await request(server)
      .get(`${versionsPath}/${first.id}/state`)
      .set(auth(viewer.token))
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = []
        res.on('data', (chunk: Buffer) => chunks.push(chunk))
        res.on('end', () => callback(null, Buffer.concat(chunks)))
      })
      .expect(200)
    const previewState = preview.body as Buffer
    const previewDoc = new Y.Doc()
    Y.applyUpdate(previewDoc, previewState)
    expect([...previewDoc.getMap('elements').keys()]).toEqual([firstElement])
    previewDoc.destroy()

    await db.board.update({
      where: { id: board.id },
      data: { thumbnail: PNG_ONE_PIXEL, thumbnailUpdatedAt: new Date() },
    })

    const restorePath = `${versionsPath}/${first.id}/restore`
    await request(server).post(restorePath).set(auth(editor.token)).expect(403)
    await request(server).post(restorePath).set(auth(viewer.token)).expect(403)
    await request(server)
      .post(restorePath)
      .set(auth(outsider.token))
      .expect(404)
    const restoredResponse = await request(server)
      .post(restorePath)
      .set(auth(owner.token))
      .expect(201)
    const restored = restoreVersionResponseSchema.parse(
      restoredResponse.body,
    ).data
    expect(restored).toMatchObject({ boardId: board.id, generation: 2 })

    const boardRow = await db.board.findUniqueOrThrow({
      where: { id: board.id },
    })
    expect(boardRow).toMatchObject({
      generation: 2,
      headSeq: 0,
      thumbnail: null,
      thumbnailUpdatedAt: null,
    })
    const backup = await db.boardVersion.findUniqueOrThrow({
      where: { id: restored.preservedVersionId },
    })
    expect(backup).toMatchObject({
      kind: 'BACKUP',
      sourceGeneration: 1,
      sourceSeq: 2,
    })
    const backupDoc = new Y.Doc()
    Y.applyUpdate(backupDoc, backup.state)
    expect(new Set(backupDoc.getMap('elements').keys())).toEqual(
      new Set([firstElement, secondElement]),
    )
    backupDoc.destroy()
    const restoredRow = await db.boardVersion.findUniqueOrThrow({
      where: { id: restored.versionId },
    })
    expect(restoredRow).toMatchObject({
      kind: 'RESTORE',
      restoredFromId: first.id,
      sourceGeneration: 2,
      sourceSeq: 0,
    })

    const afterRestore = await request(server)
      .get(versionsPath)
      .set(auth(owner.token))
      .expect(200)
    const afterItems = boardVersionListResponseSchema.parse(afterRestore.body)
      .data.items
    expect(
      afterItems.find((item) => item.id === restored.versionId),
    ).toMatchObject({
      kind: 'RESTORE',
      isCurrent: true,
      restoredFromId: first.id,
    })

    await db.board.update({
      where: { id: board.id },
      data: { access: 'LINK' },
    })
    const publicList = await request(server).get(versionsPath).expect(200)
    expect(
      boardVersionListResponseSchema.parse(publicList.body).data.items.length,
    ).toBeGreaterThanOrEqual(4)
    await request(server).get(`${versionsPath}/${first.id}/state`).expect(200)
    await request(server)
      .post(versionsPath)
      .send({ label: 'Anonymous write' })
      .expect(401)
  })

  it('captures automatic checkpoints by threshold and interval', async () => {
    const owner = await account('owner')
    const board = await createBoard(owner.token, 'Automatic versions board')
    await seedElement(board.id, owner.id, randomUUID())
    const policy = { intervalMs: 60_000, minUpdates: 2 }
    await captureDueAutomaticVersions(db, policy, new Date())
    expect(
      await db.boardVersion.count({
        where: { boardId: board.id, kind: 'AUTOMATIC' },
      }),
    ).toBe(0)

    await seedElement(board.id, owner.id, randomUUID())
    await captureDueAutomaticVersions(db, policy, new Date())
    const automatic = await db.boardVersion.findFirstOrThrow({
      where: { boardId: board.id, kind: 'AUTOMATIC' },
    })
    expect(automatic).toMatchObject({
      label: 'Automatic checkpoint',
      sourceGeneration: 1,
      sourceSeq: 2,
      creatorId: owner.id,
    })
    await captureDueAutomaticVersions(db, policy, new Date())
    expect(
      await db.boardVersion.count({
        where: { boardId: board.id, kind: 'AUTOMATIC' },
      }),
    ).toBe(1)

    const intervalBoard = await createBoard(owner.token, 'Interval board')
    await seedElement(intervalBoard.id, owner.id, randomUUID())
    const intervalPolicy = { intervalMs: 1_000, minUpdates: 10 }
    const future = new Date(Date.now() + 2_000)
    await captureDueAutomaticVersions(db, intervalPolicy, future)
    expect(
      await db.boardVersion.count({
        where: { boardId: intervalBoard.id, kind: 'AUTOMATIC' },
      }),
    ).toBe(1)
  })

  it('stores validated board thumbnails and enforces board read/write access', async () => {
    const owner = await account('owner')
    const editor = await account('editor')
    const viewer = await account('viewer')
    const outsider = await account('outsider')
    const board = await createBoard(owner.token, 'Thumbnail board')
    await addMember(board.id, editor.id, 'EDITOR')
    await addMember(board.id, viewer.id, 'VIEWER')
    const path = `/api/v1/boards/${board.id}/thumbnail`

    await request(server).get(path).set(auth(owner.token)).expect(404)
    await request(server)
      .put(path)
      .set(auth(viewer.token))
      .set('Content-Type', 'image/png')
      .send(PNG_ONE_PIXEL)
      .expect(403)
    await request(server)
      .put(path)
      .set(auth(outsider.token))
      .set('Content-Type', 'image/png')
      .send(PNG_ONE_PIXEL)
      .expect(404)
    await request(server)
      .put(path)
      .set(auth(owner.token))
      .set('Content-Type', 'image/png')
      .send(Buffer.from('not a png'))
      .expect(400)
    await request(server)
      .put(path)
      .set(auth(editor.token))
      .set('Content-Type', 'image/png')
      .send(PNG_ONE_PIXEL)
      .expect(204)

    await request(server).get(path).expect(404)
    await request(server).get(path).set(auth(outsider.token)).expect(404)
    const image = await request(server)
      .get(path)
      .set(auth(viewer.token))
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = []
        res.on('data', (chunk: Buffer) => chunks.push(chunk))
        res.on('end', () => callback(null, Buffer.concat(chunks)))
      })
      .expect(200)
    expect(image.headers['content-type']).toContain('image/png')
    expect(Buffer.compare(image.body as Buffer, PNG_ONE_PIXEL)).toBe(0)

    const detail = await request(server)
      .get(`/api/v1/boards/${board.id}`)
      .set(auth(owner.token))
      .expect(200)
    const summary = boardResponseSchema.parse(detail.body).data
    expect(summary.hasThumbnail).toBe(true)
    expect(summary.thumbnailUpdatedAt).not.toBeNull()

    const listed = await request(server)
      .get('/api/v1/boards?filter=all')
      .set(auth(owner.token))
      .expect(200)
    expect(
      boardListResponseSchema
        .parse(listed.body)
        .data.items.find((item) => item.id === board.id),
    ).toMatchObject({
      hasThumbnail: true,
      thumbnailUpdatedAt: summary.thumbnailUpdatedAt,
    })

    await db.board.update({
      where: { id: board.id },
      data: { access: 'LINK' },
    })
    await request(server).get(path).expect(200)
  })
})
