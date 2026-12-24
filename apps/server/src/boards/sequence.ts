import type { Prisma, PrismaClient } from '../database/prisma.js'
import { HttpError } from '../http-error.js'
import { findBoardRole } from './authorization.js'

interface ValidatedUpdate {
  boardId: string
  generation: number
  actorId: string
  bytes: Uint8Array
}

// Internal primitive. The collaboration module must validate Yjs updates and handle receipts before exposing writes.
export function appendBoardUpdate(db: PrismaClient, change: ValidatedUpdate) {
  return db.$transaction(async (tx) => {
    const board = await lockBoardDocument(tx, change.boardId)
    const role = await findBoardRole(tx, change.boardId, change.actorId)
    if (!board || !role)
      throw new HttpError(404, 'BOARD_NOT_FOUND', 'Board not found.')
    if (role === 'VIEWER')
      throw new HttpError(403, 'FORBIDDEN', 'Write access is required.')
    if (board.generation !== change.generation) {
      throw new HttpError(
        409,
        'STALE_GENERATION',
        'The board generation changed.',
      )
    }
    return insertBoardUpdate(tx, change)
  })
}

export async function lockBoardDocument(
  tx: Prisma.TransactionClient,
  boardId: string,
) {
  const [board] = await tx.$queryRaw<{ generation: number; headSeq: number }[]>`
    SELECT generation, head_seq AS "headSeq" FROM boards
    WHERE id = ${boardId}::uuid AND deleted_at IS NULL
    FOR UPDATE
  `
  return board
}

export async function insertBoardUpdate(
  tx: Prisma.TransactionClient,
  change: ValidatedUpdate,
) {
  const updated = await tx.board.update({
    where: { id: change.boardId },
    data: { headSeq: { increment: 1 } },
    select: { headSeq: true },
  })
  return tx.boardUpdate.create({
    data: {
      boardId: change.boardId,
      generation: change.generation,
      seq: updated.headSeq,
      actorId: change.actorId,
      update: new Uint8Array(change.bytes),
    },
  })
}
