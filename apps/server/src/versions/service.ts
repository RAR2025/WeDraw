import type { Prisma, PrismaClient } from '../database/prisma.js'
import type { BoardVersionSummary, VersionKind } from '@wedraw/shared'
import type { Logger } from 'pino'
import { encodeCommittedDocument } from '../collaboration/persistence.js'
import { lockBoardDocument } from '../boards/sequence.js'
import { findBoardRole } from '../boards/authorization.js'
import { HttpError } from '../http-error.js'

export type VersionPolicy = {
  intervalMs: number
  minUpdates: number
}

type Head = { generation: number; headSeq: number }

type VersionRow = {
  id: string
  boardId: string
  sourceGeneration: number
  sourceSeq: number
  label: string | null
  kind: VersionKind
  restoredFromId: string | null
  createdAt: Date
  creator: { id: string; displayName: string | null; email: string | null }
}

const versionSelect = {
  id: true,
  boardId: true,
  sourceGeneration: true,
  sourceSeq: true,
  label: true,
  kind: true,
  restoredFromId: true,
  createdAt: true,
  creator: { select: { id: true, displayName: true, email: true } },
} satisfies Prisma.BoardVersionSelect

function creatorName(creator: VersionRow['creator']) {
  const displayName = creator.displayName?.trim()
  if (displayName) return displayName.slice(0, 160)
  const local = creator.email?.split('@')[0]?.trim()
  return (local || 'Member').slice(0, 160)
}

function toSummary(row: VersionRow, head: Head): BoardVersionSummary {
  return {
    id: row.id,
    boardId: row.boardId,
    label: row.label,
    kind: row.kind,
    creator: { id: row.creator.id, name: creatorName(row.creator) },
    sourceGeneration: row.sourceGeneration,
    sourceSeq: row.sourceSeq,
    restoredFromId: row.restoredFromId,
    isCurrent:
      row.sourceGeneration === head.generation &&
      row.sourceSeq === head.headSeq,
    createdAt: row.createdAt.toISOString(),
  }
}

function truncatedLabel(value: string) {
  return value.slice(0, 160)
}

export async function listBoardVersions(
  db: PrismaClient,
  boardId: string,
  limit = 100,
) {
  const board = await db.board.findFirst({
    where: { id: boardId, deletedAt: null },
    select: { generation: true, headSeq: true },
  })
  if (!board) throw new HttpError(404, 'BOARD_NOT_FOUND', 'Board not found.')
  const rows = await db.boardVersion.findMany({
    where: { boardId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit,
    select: versionSelect,
  })
  return rows.map((row) => toSummary(row, board))
}

export async function createNamedBoardVersion(
  db: PrismaClient,
  boardId: string,
  creatorId: string,
  label: string,
) {
  return db.$transaction(async (tx) => {
    const head = await lockBoardDocument(tx, boardId)
    if (!head) throw new HttpError(404, 'BOARD_NOT_FOUND', 'Board not found.')
    const role = await findBoardRole(tx, boardId, creatorId)
    if (!role) throw new HttpError(404, 'BOARD_NOT_FOUND', 'Board not found.')
    if (role === 'VIEWER')
      throw new HttpError(
        403,
        'FORBIDDEN',
        'Write access is required to save a version.',
      )
    const state = await encodeCommittedDocument(tx, boardId, head)
    const created = await tx.boardVersion.create({
      data: {
        boardId,
        sourceGeneration: head.generation,
        sourceSeq: head.headSeq,
        state: new Uint8Array(state),
        label: truncatedLabel(label),
        kind: 'MANUAL',
        creatorId,
      },
      select: versionSelect,
    })
    return toSummary(created, head)
  })
}

export async function getBoardVersionState(
  db: PrismaClient,
  boardId: string,
  versionId: string,
) {
  const version = await db.boardVersion.findUnique({
    where: { boardId_id: { boardId, id: versionId } },
    select: { state: true },
  })
  if (!version)
    throw new HttpError(404, 'VERSION_NOT_FOUND', 'Version not found.')
  return Buffer.from(version.state)
}

export async function restoreBoardVersion(
  db: PrismaClient,
  boardId: string,
  versionId: string,
  actorId: string,
) {
  return db.$transaction(async (tx) => {
    const [board] = await tx.$queryRaw<
      { generation: number; headSeq: number; ownerId: string }[]
    >`
      SELECT generation, head_seq AS "headSeq", owner_id AS "ownerId" FROM boards
      WHERE id = ${boardId}::uuid AND deleted_at IS NULL
      FOR UPDATE
    `
    if (!board) throw new HttpError(404, 'BOARD_NOT_FOUND', 'Board not found.')
    if (board.ownerId !== actorId)
      throw new HttpError(
        403,
        'FORBIDDEN',
        'Only the board owner can restore a version.',
      )
    const target = await tx.boardVersion.findUnique({
      where: { boardId_id: { boardId, id: versionId } },
      select: { id: true, state: true, label: true },
    })
    if (!target)
      throw new HttpError(404, 'VERSION_NOT_FOUND', 'Version not found.')

    const currentState = await encodeCommittedDocument(tx, boardId, board)
    const backup = await tx.boardVersion.create({
      data: {
        boardId,
        sourceGeneration: board.generation,
        sourceSeq: board.headSeq,
        state: new Uint8Array(currentState),
        creatorId: actorId,
        kind: 'BACKUP',
        label: truncatedLabel(
          target.label ? 'Before restoring: ' + target.label : 'Before restore',
        ),
      },
      select: { id: true },
    })

    const generation = board.generation + 1
    const state = new Uint8Array(target.state)
    await tx.boardSnapshot.upsert({
      where: { boardId_generation: { boardId, generation } },
      create: { boardId, generation, throughSeq: 0, state },
      update: { throughSeq: 0, state },
    })
    await tx.board.update({
      where: { id: boardId },
      data: {
        generation,
        headSeq: 0,
        thumbnail: null,
        thumbnailUpdatedAt: null,
      },
    })
    const restored = await tx.boardVersion.create({
      data: {
        boardId,
        sourceGeneration: generation,
        sourceSeq: 0,
        state,
        creatorId: actorId,
        restoredFromId: target.id,
        kind: 'RESTORE',
        label: target.label
          ? truncatedLabel('Restored: ' + target.label)
          : 'Restored version',
      },
      select: { id: true },
    })
    return {
      boardId,
      generation,
      versionId: restored.id,
      preservedVersionId: backup.id,
    }
  })
}

type VersionCandidate = {
  boardId: string
  ownerId: string
  generation: number
  headSeq: number
  updatedAt: Date
}

type LatestVersion = {
  sourceGeneration: number
  sourceSeq: number
  createdAt: Date
}

function versionDue(
  board: { generation: number; headSeq: number; updatedAt: Date },
  latest: LatestVersion | null,
  policy: VersionPolicy,
  now: Date,
) {
  if (board.headSeq <= 0) return false
  if (!latest) {
    return (
      board.headSeq >= policy.minUpdates ||
      now.getTime() - board.updatedAt.getTime() >= policy.intervalMs
    )
  }
  if (latest.sourceGeneration !== board.generation) return true
  const changes = board.headSeq - latest.sourceSeq
  if (changes <= 0) return false
  return (
    changes >= policy.minUpdates ||
    now.getTime() - latest.createdAt.getTime() >= policy.intervalMs
  )
}

async function captureAutomaticVersion(
  db: PrismaClient,
  boardId: string,
  policy: VersionPolicy,
  now: Date,
) {
  return db.$transaction(async (tx) => {
    const head = await lockBoardDocument(tx, boardId)
    if (!head) return null
    const board = await tx.board.findFirst({
      where: { id: boardId, deletedAt: null },
      select: {
        generation: true,
        headSeq: true,
        ownerId: true,
        updatedAt: true,
      },
    })
    if (!board) return null
    const latest = await tx.boardVersion.findFirst({
      where: { boardId, kind: { not: 'BACKUP' } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { sourceGeneration: true, sourceSeq: true, createdAt: true },
    })
    if (!versionDue(board, latest, policy, now)) return null
    const state = await encodeCommittedDocument(tx, boardId, head)
    const created = await tx.boardVersion.create({
      data: {
        boardId,
        sourceGeneration: head.generation,
        sourceSeq: head.headSeq,
        state: new Uint8Array(state),
        label: 'Automatic checkpoint',
        kind: 'AUTOMATIC',
        creatorId: board.ownerId,
      },
      select: { id: true },
    })
    return created.id
  })
}

export async function captureDueAutomaticVersions(
  db: PrismaClient,
  policy: VersionPolicy,
  now = new Date(),
  logger?: Logger,
) {
  const candidates = await db.$queryRaw<VersionCandidate[]>`
    SELECT b.id AS "boardId", b.owner_id AS "ownerId", b.generation,
      b.head_seq AS "headSeq", b.updated_at AS "updatedAt"
    FROM boards b
    WHERE b.deleted_at IS NULL AND b.head_seq > 0
    ORDER BY b.updated_at ASC, b.id
    LIMIT 25
  `
  let captured = 0
  for (const candidate of candidates) {
    try {
      const id = await captureAutomaticVersion(
        db,
        candidate.boardId,
        policy,
        now,
      )
      if (id) captured += 1
    } catch (err) {
      logger?.warn(
        { err, boardId: candidate.boardId },
        'automatic version failed',
      )
    }
  }
  return captured
}

export function startVersionWorker(
  db: PrismaClient,
  policy: VersionPolicy,
  logger: Logger,
) {
  let pending: Promise<void> | undefined
  let stopped = false
  async function run() {
    const count = await captureDueAutomaticVersions(
      db,
      policy,
      new Date(),
      logger,
    )
    if (count > 0) logger.info({ count }, 'automatic board versions captured')
  }
  const timer = setInterval(
    () => {
      if (pending || stopped) return
      pending = run()
        .catch((err: unknown) =>
          logger.warn({ err }, 'automatic version scan failed'),
        )
        .finally(() => {
          pending = undefined
        })
    },
    Math.min(60_000, Math.max(5_000, Math.floor(policy.intervalMs / 2))),
  )
  timer.unref()
  return async () => {
    stopped = true
    clearInterval(timer)
    await pending
  }
}
