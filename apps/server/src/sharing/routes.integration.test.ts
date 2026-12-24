import { createHash, randomUUID } from 'node:crypto'
import { createPrismaClient, type PrismaClient } from '../database/prisma.js'
import {
  acceptInvitationResponseSchema,
  apiErrorSchema,
  boardMemberListResponseSchema,
  boardResponseSchema,
  createdInvitationResponseSchema,
  currentUserResponseSchema,
  invitationListResponseSchema,
  invitationPreviewResponseSchema,
  restoreVersionResponseSchema,
} from '@wedraw/shared'
import pino from 'pino'
import request from 'supertest'
import * as Y from 'yjs'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createBoardAccessEvents } from '../access-events.js'
import { createApp } from '../app.js'
import {
  createRecordingEmailService,
  type RecordingEmailService,
} from '../email/index.js'
import { HttpError } from '../http-error.js'
import type { VerifyToken } from '../identity/firebase.js'
import { purgeRevokedInvitations } from './cleanup.js'

const databaseUrl = process.env.TEST_DATABASE_URL

describe.skipIf(!databaseUrl)('sharing REST API with PostgreSQL', () => {
  let db: PrismaClient
  let server: ReturnType<typeof createApp>
  let emails: RecordingEmailService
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
      aud: 'sharing-test',
      iss: 'sharing-test',
      iat: 0,
      auth_time: 0,
      exp: Math.floor(Date.now() / 1000) + 3600,
      firebase: { identities: {}, sign_in_provider: 'custom' },
    } as Awaited<ReturnType<VerifyToken>>
  }

  beforeAll(() => {
    db = createPrismaClient(databaseUrl!)
    emails = createRecordingEmailService()
    server = createApp({
      allowedOrigins: [],
      isReady: () => true,
      logger: pino({ level: 'silent' }),
      identity: { db, verifyToken },
      sharing: {
        email: emails,
        accessEvents: createBoardAccessEvents(),
        invitationBaseUrl: 'http://localhost:5173',
        invitationTtlHours: 168,
      },
    })
  })

  beforeEach(() => {
    emails.messages.length = 0
  })

  afterAll(async () => {
    if (!db) return
    try {
      const boards = { boardId: { in: boardIds } }
      await db.invitation.deleteMany({ where: boards })
      await db.boardFavourite.deleteMany({ where: boards })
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

  function newToken() {
    const n = ++sequence
    const token = 'sharing-token-' + n
    accounts.set(token, {
      uid: 'sharing-' + randomUUID(),
      email: `sharing-${n}-${randomUUID().slice(0, 8)}@example.test`,
      name: 'Sharing user ' + n,
    })
    return token
  }

  const auth = (token: string) => ({ Authorization: 'Bearer ' + token })

  async function account() {
    const token = newToken()
    const response = await request(server)
      .get('/api/v1/users/me')
      .set(auth(token))
      .expect(200)
    const user = currentUserResponseSchema.parse(response.body).data
    userIds.push(user.id)
    return { token, id: user.id, email: accounts.get(token)!.email }
  }

  async function createBoard(token: string, title = 'Shared board') {
    const response = await request(server)
      .post('/api/v1/boards')
      .set(auth(token))
      .send({ title })
      .expect(201)
    const board = boardResponseSchema.parse(response.body).data
    boardIds.push(board.id)
    return board
  }

  async function invite(
    token: string,
    boardId: string,
    body: Record<string, unknown> = {},
  ) {
    const response = await request(server)
      .post('/api/v1/boards/' + boardId + '/invitations')
      .set(auth(token))
      .send(body)
      .expect(201)
    return createdInvitationResponseSchema.parse(response.body).data
  }

  async function addMember(
    boardId: string,
    userId: string,
    role: 'EDITOR' | 'VIEWER',
  ) {
    await db.boardMember.create({ data: { boardId, userId, role } })
  }

  it('stores only token hashes and accepts invitations in one transaction', async () => {
    const owner = await account()
    const invitee = await account()
    const outsider = await account()
    const board = await createBoard(owner.token, 'Invitation board')

    const created = await invite(owner.token, board.id, {
      email: invitee.email,
      role: 'EDITOR',
      expiresInHours: 24,
    })
    expect(created.token).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(created.inviteUrl).toBe(
      'http://localhost:5173/invite/' + created.token,
    )
    expect(created.invitation).toMatchObject({
      email: invitee.email,
      role: 'EDITOR',
      status: 'PENDING',
      redeemedAt: null,
      revokedAt: null,
    })

    const stored = await db.invitation.findUniqueOrThrow({
      where: { id: created.invitation.id },
    })
    expect(stored.email).toBe(invitee.email)
    expect(Buffer.from(stored.tokenDigest)).toHaveLength(32)
    expect(Buffer.from(stored.tokenDigest).toString('hex')).toBe(
      createHash('sha256').update(created.token).digest('hex'),
    )
    expect(Buffer.from(stored.tokenDigest).toString('utf8')).not.toContain(
      created.token,
    )

    expect(emails.messages).toHaveLength(1)
    expect(emails.messages[0]).toMatchObject({ to: invitee.email })
    expect(emails.messages[0]!.subject).toContain('Invitation board')
    expect(emails.messages[0]!.text).toContain(created.inviteUrl)

    const preview = await request(server)
      .get('/api/v1/invitations/' + created.token)
      .set(auth(invitee.token))
      .expect(200)
    expect(
      invitationPreviewResponseSchema.parse(preview.body).data,
    ).toMatchObject({
      board: { id: board.id, title: 'Invitation board' },
      role: 'EDITOR',
      email: invitee.email,
      status: 'PENDING',
    })

    const mismatch = await request(server)
      .get('/api/v1/invitations/' + created.token)
      .set(auth(outsider.token))
      .expect(403)
    expect(apiErrorSchema.parse(mismatch.body).error.code).toBe(
      'INVITATION_EMAIL_MISMATCH',
    )

    const accepted = await request(server)
      .post('/api/v1/invitations/accept')
      .set(auth(invitee.token))
      .send({ token: created.token })
      .expect(200)
    expect(
      acceptInvitationResponseSchema.parse(accepted.body).data,
    ).toMatchObject({ board: { id: board.id }, role: 'EDITOR' })
    expect(
      await db.boardMember.findUnique({
        where: { boardId_userId: { boardId: board.id, userId: invitee.id } },
      }),
    ).toMatchObject({ role: 'EDITOR' })
    const redeemed = await db.invitation.findUniqueOrThrow({
      where: { id: created.invitation.id },
    })
    expect(redeemed.redeemedAt).not.toBeNull()
    expect(redeemed.redeemedById).toBe(invitee.id)

    const repeated = await request(server)
      .post('/api/v1/invitations/accept')
      .set(auth(invitee.token))
      .send({ token: created.token })
      .expect(410)
    expect(apiErrorSchema.parse(repeated.body).error.code).toBe(
      'INVITATION_REDEEMED',
    )

    const shared = await request(server)
      .get('/api/v1/boards')
      .query({ filter: 'shared' })
      .set(auth(invitee.token))
      .expect(200)
    expect(
      (shared.body as { data: { items: { id: string }[] } }).data.items.map(
        ({ id }) => id,
      ),
    ).toContain(board.id)
  })

  it('rejects expired and revoked invitations', async () => {
    const owner = await account()
    const invitee = await account()
    const board = await createBoard(owner.token, 'Expiring board')

    const expiring = await invite(owner.token, board.id, { role: 'VIEWER' })
    await db.invitation.update({
      where: { id: expiring.invitation.id },
      data: {
        createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
        expiresAt: new Date(Date.now() - 60 * 60 * 1000),
      },
    })
    for (const response of [
      await request(server)
        .get('/api/v1/invitations/' + expiring.token)
        .set(auth(invitee.token))
        .expect(410),
      await request(server)
        .post('/api/v1/invitations/accept')
        .set(auth(invitee.token))
        .send({ token: expiring.token })
        .expect(410),
    ]) {
      expect(apiErrorSchema.parse(response.body).error.code).toBe(
        'INVITATION_EXPIRED',
      )
    }

    const revoked = await invite(owner.token, board.id, { role: 'EDITOR' })
    await request(server)
      .delete(
        '/api/v1/boards/' + board.id + '/invitations/' + revoked.invitation.id,
      )
      .set(auth(owner.token))
      .expect(204)
    await request(server)
      .delete(
        '/api/v1/boards/' + board.id + '/invitations/' + revoked.invitation.id,
      )
      .set(auth(owner.token))
      .expect(204)
    const revokedPreview = await request(server)
      .get('/api/v1/invitations/' + revoked.token)
      .set(auth(invitee.token))
      .expect(410)
    expect(apiErrorSchema.parse(revokedPreview.body).error.code).toBe(
      'INVITATION_REVOKED',
    )
    await request(server)
      .post('/api/v1/invitations/accept')
      .set(auth(invitee.token))
      .send({ token: revoked.token })
      .expect(410)
    await request(server)
      .get('/api/v1/invitations/short-token')
      .set(auth(invitee.token))
      .expect(400)
  })

  it('enforces every role on board and sharing operations', async () => {
    const owner = await account()
    const editor = await account()
    const viewer = await account()
    const outsider = await account()
    const board = await createBoard(owner.token, 'Role matrix')
    await addMember(board.id, editor.id, 'EDITOR')
    await addMember(board.id, viewer.id, 'VIEWER')

    for (const token of [owner.token, editor.token, viewer.token]) {
      await request(server)
        .get('/api/v1/boards/' + board.id)
        .set(auth(token))
        .expect(200)
      await request(server)
        .get('/api/v1/boards/' + board.id + '/members')
        .set(auth(token))
        .expect(200)
    }
    await request(server)
      .get('/api/v1/boards/' + board.id)
      .set(auth(outsider.token))
      .expect(404)
    await request(server)
      .get('/api/v1/boards/' + board.id + '/members')
      .set(auth(outsider.token))
      .expect(404)

    await request(server)
      .patch('/api/v1/boards/' + board.id)
      .set(auth(owner.token))
      .send({ title: 'Renamed by owner' })
      .expect(200)
    for (const token of [editor.token, viewer.token]) {
      await request(server)
        .patch('/api/v1/boards/' + board.id)
        .set(auth(token))
        .send({ title: 'Denied rename' })
        .expect(403)
    }
    await request(server)
      .patch('/api/v1/boards/' + board.id)
      .set(auth(outsider.token))
      .send({ title: 'Outsider rename' })
      .expect(404)

    await request(server)
      .post('/api/v1/boards/' + board.id + '/invitations')
      .set(auth(owner.token))
      .send({ role: 'VIEWER' })
      .expect(201)
    for (const token of [editor.token, viewer.token]) {
      await request(server)
        .post('/api/v1/boards/' + board.id + '/invitations')
        .set(auth(token))
        .send({ role: 'VIEWER' })
        .expect(403)
      await request(server)
        .get('/api/v1/boards/' + board.id + '/invitations')
        .set(auth(token))
        .expect(403)
    }
    await request(server)
      .post('/api/v1/boards/' + board.id + '/invitations')
      .set(auth(outsider.token))
      .send({ role: 'VIEWER' })
      .expect(404)
    await request(server)
      .get('/api/v1/boards/' + board.id + '/invitations')
      .set(auth(outsider.token))
      .expect(404)

    await request(server)
      .patch('/api/v1/boards/' + board.id + '/members/' + editor.id)
      .set(auth(owner.token))
      .send({ role: 'VIEWER' })
      .expect(200)
    for (const token of [editor.token, viewer.token]) {
      await request(server)
        .patch('/api/v1/boards/' + board.id + '/members/' + viewer.id)
        .set(auth(token))
        .send({ role: 'EDITOR' })
        .expect(403)
    }
    await request(server)
      .patch('/api/v1/boards/' + board.id + '/members/' + viewer.id)
      .set(auth(outsider.token))
      .send({ role: 'EDITOR' })
      .expect(404)

    await request(server)
      .post('/api/v1/boards/' + board.id + '/leave')
      .set(auth(owner.token))
      .expect(409)
    await request(server)
      .post('/api/v1/boards/' + board.id + '/leave')
      .set(auth(editor.token))
      .expect(204)
    await request(server)
      .post('/api/v1/boards/' + board.id + '/leave')
      .set(auth(editor.token))
      .expect(404)
    await request(server)
      .post('/api/v1/boards/' + board.id + '/leave')
      .set(auth(outsider.token))
      .expect(404)
  })

  it('lists, changes, and removes members while protecting the owner', async () => {
    const owner = await account()
    const editor = await account()
    const viewer = await account()
    const board = await createBoard(owner.token, 'Member board')
    await addMember(board.id, editor.id, 'EDITOR')
    await addMember(board.id, viewer.id, 'VIEWER')
    await db.boardFavourite.create({
      data: { boardId: board.id, userId: editor.id },
    })

    const listed = await request(server)
      .get('/api/v1/boards/' + board.id + '/members')
      .set(auth(owner.token))
      .expect(200)
    const members = boardMemberListResponseSchema.parse(listed.body).data.items
    expect(members[0]).toMatchObject({
      userId: owner.id,
      role: 'OWNER',
      isOwner: true,
    })
    expect(members).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ userId: editor.id, role: 'EDITOR' }),
        expect.objectContaining({ userId: viewer.id, role: 'VIEWER' }),
      ]),
    )

    await request(server)
      .patch('/api/v1/boards/' + board.id + '/members/' + owner.id)
      .set(auth(owner.token))
      .send({ role: 'VIEWER' })
      .expect(409)
    await request(server)
      .patch('/api/v1/boards/' + board.id + '/members/' + editor.id)
      .set(auth(owner.token))
      .send({ role: 'OWNER' })
      .expect(400)
    await request(server)
      .patch('/api/v1/boards/' + board.id + '/members/' + randomUUID())
      .set(auth(owner.token))
      .send({ role: 'VIEWER' })
      .expect(404)
    await request(server)
      .delete('/api/v1/boards/' + board.id + '/members/' + viewer.id)
      .set(auth(editor.token))
      .expect(403)
    await request(server)
      .delete('/api/v1/boards/' + board.id + '/members/' + owner.id)
      .set(auth(owner.token))
      .expect(409)
    await request(server)
      .post('/api/v1/boards/' + board.id + '/leave')
      .set(auth(owner.token))
      .expect(409)

    await request(server)
      .delete('/api/v1/boards/' + board.id + '/members/' + editor.id)
      .set(auth(owner.token))
      .expect(204)
    expect(
      await db.boardMember.findUnique({
        where: { boardId_userId: { boardId: board.id, userId: editor.id } },
      }),
    ).toBeNull()
    expect(
      await db.boardFavourite.findUnique({
        where: { boardId_userId: { boardId: board.id, userId: editor.id } },
      }),
    ).toBeNull()

    await request(server)
      .delete('/api/v1/boards/' + board.id + '/members/' + viewer.id)
      .set(auth(viewer.token))
      .expect(204)
    expect(
      await db.boardMember.findUnique({
        where: { boardId_userId: { boardId: board.id, userId: viewer.id } },
      }),
    ).toBeNull()
  })

  it('restores board versions only for the owner and starts a new generation', async () => {
    const owner = await account()
    const editor = await account()
    const viewer = await account()
    const outsider = await account()
    const board = await createBoard(owner.token, 'Version board')
    await addMember(board.id, editor.id, 'EDITOR')
    await addMember(board.id, viewer.id, 'VIEWER')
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
        label: 'Before cleanup',
        creatorId: owner.id,
      },
    })
    const path =
      '/api/v1/boards/' + board.id + '/versions/' + version.id + '/restore'
    await request(server).post(path).set(auth(editor.token)).expect(403)
    await request(server).post(path).set(auth(viewer.token)).expect(403)
    await request(server).post(path).set(auth(outsider.token)).expect(404)

    const restored = await request(server)
      .post(path)
      .set(auth(owner.token))
      .expect(201)
    const result = restoreVersionResponseSchema.parse(restored.body).data
    expect(result).toMatchObject({ boardId: board.id, generation: 2 })
    const boardRow = await db.board.findUniqueOrThrow({
      where: { id: board.id },
    })
    expect(boardRow).toMatchObject({ generation: 2, headSeq: 0 })
    const snapshot = await db.boardSnapshot.findUniqueOrThrow({
      where: {
        boardId_generation: { boardId: board.id, generation: 2 },
      },
    })
    expect(snapshot.throughSeq).toBe(0)
    expect([...snapshot.state]).toEqual([...state])
    const recorded = await db.boardVersion.findUniqueOrThrow({
      where: { id: result.versionId },
    })
    expect(recorded.restoredFromId).toBe(version.id)
    expect(recorded.sourceGeneration).toBe(2)

    await request(server)
      .post(
        '/api/v1/boards/' + board.id + '/versions/' + randomUUID() + '/restore',
      )
      .set(auth(owner.token))
      .expect(404)
  })

  it('serializes invitation listing and revocation to the owner', async () => {
    const owner = await account()
    const board = await createBoard(owner.token, 'Invitation list')
    await invite(owner.token, board.id, { role: 'EDITOR' })
    const listed = await request(server)
      .get('/api/v1/boards/' + board.id + '/invitations')
      .set(auth(owner.token))
      .expect(200)
    const items = invitationListResponseSchema.parse(listed.body).data.items
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ role: 'EDITOR', status: 'PENDING' })
  })

  it('purges revoked invitations after five days and keeps recent or pending ones', async () => {
    const owner = await account()
    const board = await createBoard(owner.token, 'Invitation cleanup')
    const old = await invite(owner.token, board.id, { role: 'VIEWER' })
    const recent = await invite(owner.token, board.id, { role: 'VIEWER' })
    const pending = await invite(owner.token, board.id, { role: 'VIEWER' })
    for (const invitation of [old, recent]) {
      await request(server)
        .delete(
          '/api/v1/boards/' +
            board.id +
            '/invitations/' +
            invitation.invitation.id,
        )
        .set(auth(owner.token))
        .expect(204)
    }
    await db.invitation.update({
      where: { id: old.invitation.id },
      data: {
        createdAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        revokedAt: new Date(Date.now() - 6 * 24 * 60 * 60 * 1000),
      },
    })

    expect(await purgeRevokedInvitations(db)).toBeGreaterThanOrEqual(1)
    expect(
      await db.invitation.findUnique({ where: { id: old.invitation.id } }),
    ).toBeNull()
    expect(
      await db.invitation.findUnique({ where: { id: recent.invitation.id } }),
    ).not.toBeNull()
    expect(
      await db.invitation.findUnique({ where: { id: pending.invitation.id } }),
    ).not.toBeNull()
  })
})
