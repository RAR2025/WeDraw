import { randomUUID } from 'node:crypto'
import { createPrismaClient, type PrismaClient } from '../database/prisma.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { appendBoardUpdate } from './sequence.js'

const databaseUrl = process.env.TEST_DATABASE_URL

describe.skipIf(!databaseUrl)('PostgreSQL board schema', () => {
  let db: PrismaClient
  let ownerId: string
  let boardId: string
  let otherBoardId: string
  let viewerId: string

  beforeAll(async () => {
    db = createPrismaClient(databaseUrl!)
    const owner = await db.user.create({
      data: { firebaseUid: 'integration:' + randomUUID() },
    })
    ownerId = owner.id
    viewerId = (
      await db.user.create({
        data: { firebaseUid: 'integration:' + randomUUID() },
      })
    ).id
    boardId = (
      await db.board.create({ data: { ownerId, title: 'Concurrency fixture' } })
    ).id
    otherBoardId = (
      await db.board.create({ data: { ownerId, title: 'Second board' } })
    ).id
    await db.boardMember.create({
      data: { boardId, userId: viewerId, role: 'VIEWER' },
    })
  })

  afterAll(async () => {
    if (!db) return
    const ids = [boardId, otherBoardId].filter(Boolean)
    try {
      await db.comment.deleteMany({ where: { boardId: { in: ids } } })
      await db.boardVersion.deleteMany({ where: { boardId: { in: ids } } })
      await db.boardSnapshot.deleteMany({ where: { boardId: { in: ids } } })
      await db.boardUpdate.deleteMany({ where: { boardId: { in: ids } } })
      await db.boardMember.deleteMany({ where: { boardId: { in: ids } } })
      await db.board.deleteMany({ where: { id: { in: ids } } })
      await db.user.deleteMany({
        where: { id: { in: [ownerId, viewerId].filter(Boolean) } },
      })
    } finally {
      await db.$disconnect()
    }
  })

  it('restricts missing foreign keys, duplicate memberships, and delegated ownership', async () => {
    await expect(
      db.board.create({ data: { ownerId: randomUUID(), title: 'Invalid' } }),
    ).rejects.toMatchObject({ code: 'P2003' })
    await expect(
      db.boardMember.create({
        data: { boardId, userId: viewerId, role: 'VIEWER' },
      }),
    ).rejects.toMatchObject({ code: 'P2002' })
    await expect(
      db.boardMember.create({
        data: { boardId: otherBoardId, userId: viewerId, role: 'OWNER' },
      }),
    ).rejects.toThrow(/board_members_role_check/)
    await expect(
      db.invitation.create({
        data: {
          boardId,
          issuerId: ownerId,
          role: 'OWNER',
          tokenDigest: new Uint8Array([1]),
          expiresAt: new Date(Date.now() + 60000),
        },
      }),
    ).rejects.toThrow(/invitations_lifecycle_check/)
  })

  it('keeps comment replies and version restores within the same board', async () => {
    const parent = await db.comment.create({
      data: { boardId, authorId: ownerId, body: 'Parent' },
    })
    await expect(
      db.comment.create({
        data: {
          boardId: otherBoardId,
          authorId: ownerId,
          parentId: parent.id,
          body: 'Wrong board',
        },
      }),
    ).rejects.toMatchObject({ code: 'P2003' })
    const payload = {
      sourceGeneration: 1,
      sourceSeq: 0,
      creatorId: ownerId,
      state: new Uint8Array([0, 0]),
    }
    const version = await db.boardVersion.create({
      data: { boardId, ...payload },
    })
    await expect(
      db.boardVersion.create({
        data: { boardId: otherBoardId, restoredFromId: version.id, ...payload },
      }),
    ).rejects.toMatchObject({ code: 'P2003' })
    const snapshot = await db.boardSnapshot.create({
      data: { boardId, generation: 1, throughSeq: 0, state: payload.state },
    })
    expect([...snapshot.state]).toEqual([0, 0])
  })

  it('serializes concurrent binary writes and rolls back a failed allocation', async () => {
    const change = {
      boardId,
      generation: 1,
      actorId: ownerId,
      bytes: new Uint8Array([0, 0]),
    }
    await expect(
      appendBoardUpdate(db, { ...change, actorId: viewerId }),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      appendBoardUpdate(db, { ...change, generation: 2 }),
    ).rejects.toMatchObject({ status: 409 })
    await expect(
      appendBoardUpdate(db, { ...change, bytes: new Uint8Array() }),
    ).rejects.toThrow(/board_updates_position_check/)
    const updates = await Promise.all(
      Array.from({ length: 6 }, () => appendBoardUpdate(db, change)),
    )
    expect(updates.map(({ seq }) => seq).sort((a, b) => a - b)).toEqual([
      1, 2, 3, 4, 5, 6,
    ])
    expect(updates.map(({ update }) => [...update])).toEqual(
      Array.from({ length: 6 }, () => [0, 0]),
    )
    expect(
      await db.board.findUniqueOrThrow({
        where: { id: boardId },
        select: { headSeq: true },
      }),
    ).toEqual({ headSeq: 6 })
    await expect(
      db.boardUpdate.create({
        data: {
          boardId,
          generation: 1,
          actorId: ownerId,
          seq: 1,
          update: change.bytes,
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' })
  })
})
