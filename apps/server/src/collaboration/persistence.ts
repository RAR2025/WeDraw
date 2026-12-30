import { createHash } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import type { Prisma, PrismaClient } from '../database/prisma.js'
import type { Logger } from 'pino'
import { MAX_COLLAB_FRAME } from '@wedraw/shared'
import * as Y from 'yjs'
import { findBoardAccess, findBoardRole } from '../boards/authorization.js'
import { insertBoardUpdate, lockBoardDocument } from '../boards/sequence.js'
import { HttpError } from '../http-error.js'

export type SnapshotLimits = { count: number; bytes: number; ageMs: number }

type Head = { generation: number; headSeq: number }
type Change = {
  boardId: string
  generation: number
  actorId: string
  updateId: string
  bytes: Uint8Array
}

function requireGeneration(board: Head, generation: number) {
  if (board.generation !== generation)
    throw new HttpError(
      409,
      'STALE_GENERATION',
      'The board generation changed.',
    )
}

export function transientDatabaseError(error: unknown) {
  if (!error || typeof error !== 'object') return false
  const code =
    'code' in error
      ? error.code
      : 'errorCode' in error
        ? error.errorCode
        : undefined
  if (
    typeof code === 'string' &&
    [
      'P1001',
      'P1002',
      'P1008',
      'P1017',
      'P2024',
      'P2028',
      'P2034',
      '57P01',
      '08006',
      '40001',
      '40P01',
      'ECONNRESET',
      'ECONNREFUSED',
      'EPIPE',
      'ETIMEDOUT',
    ].includes(code)
  )
    return true
  if (
    'cause' in error &&
    error.cause &&
    error.cause !== error &&
    transientDatabaseError(error.cause)
  )
    return true
  // The Prisma pg driver adapter surfaces pg connection errors without a code.
  return (
    error instanceof Error &&
    /Connection terminated|connection timeout|not queryable/i.test(error.message)
  )
}

async function restore(
  tx: Prisma.TransactionClient,
  boardId: string,
  head: Head,
  doc: Y.Doc,
) {
  const key = { boardId, generation: head.generation }
  const snapshot = await tx.boardSnapshot.findUnique({
    where: { boardId_generation: key },
  })
  const throughSeq = snapshot?.throughSeq ?? 0
  if (snapshot) Y.applyUpdate(doc, snapshot.state)
  const tail = await tx.boardUpdate.findMany({
    where: { ...key, seq: { gt: throughSeq } },
    orderBy: { seq: 'asc' },
    select: { seq: true, update: true },
  })
  let seq = throughSeq
  for (const update of tail) {
    if (update.seq !== ++seq) throw new Error('Document sequence has a gap')
    Y.applyUpdate(doc, update.update)
  }
  if (seq !== head.headSeq || doc.store.pendingStructs || doc.store.pendingDs)
    throw new Error('Committed document could not be reconstructed')
  return { throughSeq, snapshotBytes: snapshot?.state.length ?? 0 }
}

async function snapshotThrough(
  tx: Prisma.TransactionClient,
  boardId: string,
  head: Head,
  state: Uint8Array,
) {
  const key = { boardId, generation: head.generation }
  const data = { throughSeq: head.headSeq, state: new Uint8Array(state) }
  await tx.boardSnapshot.upsert({
    where: { boardId_generation: key },
    create: { ...key, ...data },
    update: data,
  })
  await tx.boardUpdate.deleteMany({
    where: { ...key, seq: { lte: head.headSeq } },
  })
}

export async function encodeCommittedDocument(
  tx: Prisma.TransactionClient,
  boardId: string,
  head: Head,
) {
  const doc = new Y.Doc()
  try {
    await restore(tx, boardId, head, doc)
    return Y.encodeStateAsUpdate(doc)
  } finally {
    doc.destroy()
  }
}

export function loadBoardDocument(
  db: PrismaClient,
  boardId: string,
  actorId?: string,
) {
  return db.$transaction(async (tx) => {
    const head = await lockBoardDocument(tx, boardId)
    let role = actorId ? await findBoardRole(tx, boardId, actorId) : null
    if (!role) {
      const access = await findBoardAccess(tx, boardId)
      if (access && access !== 'PRIVATE') role = 'VIEWER'
    }
    if (!head || !role)
      throw new HttpError(404, 'BOARD_NOT_FOUND', 'Board not found.')
    const doc = new Y.Doc()
    try {
      await restore(tx, boardId, head, doc)
      return { ...head, role, state: Y.encodeStateAsUpdate(doc) }
    } finally {
      doc.destroy()
    }
  })
}

export async function persistBoardUpdate(
  db: PrismaClient,
  change: Change,
  limits: SnapshotLimits,
) {
  const { boardId, generation, actorId, updateId, bytes } = change
  const key = { boardId, generation, actorId, updateId }
  const digest = createHash('sha256').update(bytes).digest()
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.$transaction(async (tx) => {
        const head = await lockBoardDocument(tx, boardId)
        const role = await findBoardRole(tx, boardId, actorId)
        if (!head || !role)
          throw new HttpError(404, 'BOARD_NOT_FOUND', 'Board not found.')
        if (role === 'VIEWER')
          throw new HttpError(403, 'FORBIDDEN', 'Write access is required.')
        requireGeneration(head, generation)

        const receipt = await tx.boardUpdateReceipt.findUnique({
          where: { boardId_generation_actorId_updateId: key },
        })
        if (receipt && !digest.equals(receipt.digest))
          throw new HttpError(
            422,
            'UPDATE_ID_CONFLICT',
            'Update ID was already used.',
          )

        const doc = new Y.Doc()
        try {
          const { throughSeq, snapshotBytes } = await restore(
            tx,
            boardId,
            head,
            doc,
          )
          // Reconstruct committed state even on retry so a room recovers an ambiguous commit.
          if (receipt)
            return {
              sequence: receipt.sequence,
              state: Y.encodeStateAsUpdate(doc),
            }
          try {
            Y.applyUpdate(doc, bytes)
          } catch {
            throw new HttpError(422, 'INVALID_UPDATE', 'Invalid Yjs update.')
          }
          if (doc.store.pendingStructs || doc.store.pendingDs)
            throw new HttpError(
              422,
              'INVALID_UPDATE',
              'Yjs update has missing dependencies.',
            )
          const state = Y.encodeStateAsUpdate(doc)
          if (state.length > MAX_COLLAB_FRAME - 64)
            throw new HttpError(422, 'BOARD_TOO_LARGE', 'Board is too large.')
          const { seq: sequence } = await insertBoardUpdate(tx, change)
          await tx.boardUpdateReceipt.create({
            data: { ...key, digest: new Uint8Array(digest), sequence },
          })
          if (
            sequence - throughSeq >= limits.count ||
            state.length - snapshotBytes >= limits.bytes
          )
            await snapshotThrough(
              tx,
              boardId,
              { generation, headSeq: sequence },
              state,
            )
          return { sequence, state }
        } finally {
          doc.destroy()
        }
      })
    } catch (error) {
      if (attempt >= 2 || !transientDatabaseError(error)) throw error
      await delay(100 * 2 ** attempt + Math.floor(Math.random() * 100))
    }
  }
}

export function compactBoardDocument(
  db: PrismaClient,
  boardId: string,
  cutoff: Date,
) {
  return db.$transaction(async (tx) => {
    const head = await lockBoardDocument(tx, boardId)
    if (!head) return
    const oldUpdate = await tx.boardUpdate.findFirst({
      where: {
        boardId,
        generation: head.generation,
        createdAt: { lte: cutoff },
      },
      select: { seq: true },
    })
    if (!oldUpdate) return
    const doc = new Y.Doc()
    try {
      await restore(tx, boardId, head, doc)
      await snapshotThrough(tx, boardId, head, Y.encodeStateAsUpdate(doc))
    } finally {
      doc.destroy()
    }
  })
}

export function startSnapshotWorker(
  db: PrismaClient,
  limits: SnapshotLimits,
  logger: Logger,
) {
  let pending: Promise<void> | undefined
  let stopped = false
  async function run() {
    const cutoff = new Date(Date.now() - limits.ageMs)
    const boards = await db.$queryRaw<{ boardId: string }[]>`
      SELECT u.board_id AS "boardId"
      FROM board_updates u JOIN boards b ON b.id = u.board_id AND b.generation = u.generation
      WHERE b.deleted_at IS NULL AND u.created_at <= ${cutoff}
      GROUP BY u.board_id
      ORDER BY min(u.created_at), u.board_id
      LIMIT 25
    `
    for (const { boardId } of boards) {
      if (stopped) break
      try {
        await compactBoardDocument(db, boardId, cutoff)
      } catch {
        logger.warn({ boardId }, 'board snapshot failed')
      }
    }
  }
  const timer = setInterval(
    () => {
      if (pending) return
      pending = run()
        .catch(() => logger.warn('board snapshot scan failed'))
        .finally(() => {
          pending = undefined
        })
    },
    Math.min(60_000, Math.max(1000, limits.ageMs / 2)),
  )
  timer.unref()
  return async () => {
    stopped = true
    clearInterval(timer)
    await pending
  }
}
