import { Prisma, type PrismaClient } from '../database/prisma.js'
import type { Logger } from 'pino'
import { TRASH_RETENTION_MS } from '@wedraw/shared'
import { HttpError } from '../http-error.js'

const batchSize = 50
const checkIntervalMs = 15 * 60 * 1000

async function deleteLockedBoards(tx: Prisma.TransactionClient, ids: string[]) {
  if (ids.length === 0) return 0
  const where = { boardId: { in: ids } }

  // Drop same-board references before deleting comments and versions.
  await tx.comment.updateMany({
    where: { ...where, parentId: { not: null } },
    data: { parentId: null },
  })
  await tx.boardVersion.updateMany({
    where: { ...where, restoredFromId: { not: null } },
    data: { restoredFromId: null },
  })
  await tx.comment.deleteMany({ where })
  await tx.boardVersion.deleteMany({ where })
  await tx.invitation.deleteMany({ where })
  await tx.boardSnapshot.deleteMany({ where })
  await tx.boardUpdate.deleteMany({ where })
  await tx.boardFavourite.deleteMany({ where })
  await tx.boardMember.deleteMany({ where })
  const result = await tx.board.deleteMany({ where: { id: { in: ids } } })
  return result.count
}

export async function deleteSelectedTrash(
  db: PrismaClient,
  ownerId: string,
  ids: string[],
) {
  await db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM boards
      WHERE owner_id = ${ownerId}::uuid AND deleted_at IS NOT NULL
        AND id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})
      ORDER BY id
      FOR UPDATE
    `
    if (rows.length !== ids.length) {
      throw new HttpError(
        404,
        'TRASH_NOT_FOUND',
        'Some selected boards are no longer in your Trash.',
      )
    }
    await deleteLockedBoards(
      tx,
      rows.map(({ id }) => id),
    )
  })
}

export function purgeExpiredTrash(db: PrismaClient, now = new Date()) {
  const cutoff = new Date(now.getTime() - TRASH_RETENTION_MS)
  return db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM boards
      WHERE deleted_at <= ${cutoff}
      ORDER BY deleted_at, id
      LIMIT ${batchSize}
      FOR UPDATE SKIP LOCKED
    `
    return deleteLockedBoards(
      tx,
      rows.map(({ id }) => id),
    )
  })
}

export function startTrashCleanup(db: PrismaClient, logger: Logger) {
  let stopped = false
  let pending: Promise<void> | undefined

  async function purge() {
    let total = 0
    while (!stopped) {
      const count = await purgeExpiredTrash(db)
      total += count
      if (count < batchSize) break
    }
    if (total) logger.info({ count: total }, 'expired boards purged')
  }

  function run() {
    if (stopped || pending) return
    pending = purge()
      .catch((err: unknown) => logger.error({ err }, 'trash cleanup failed'))
      .finally(() => {
        pending = undefined
      })
  }

  const timer = setInterval(run, checkIntervalMs)
  timer.unref()

  return async () => {
    stopped = true
    clearInterval(timer)
    await pending
  }
}
