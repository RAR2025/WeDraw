import type { PrismaClient } from '../database/prisma.js'
import { boardIdSchema, type BoardRole } from '@wedraw/shared'
import type { RequestHandler } from 'express'
import { HttpError } from '../http-error.js'
import { getCurrentUser } from '../identity/authentication.js'

export async function findBoardRole(
  db: Pick<PrismaClient, 'board'>,
  boardId: string,
  userId: string,
): Promise<BoardRole | null> {
  const board = await db.board.findFirst({
    where: { id: boardId, deletedAt: null },
    select: {
      ownerId: true,
      members: { where: { userId }, select: { role: true } },
    },
  })
  if (!board) return null
  if (board.ownerId === userId) return 'OWNER'
  return board.members[0]?.role ?? null
}

export async function findBoardReadRole(
  db: Pick<PrismaClient, 'board'>,
  boardId: string,
  userId?: string,
): Promise<BoardRole | null> {
  if (userId) {
    const role = await findBoardRole(db, boardId, userId)
    if (role) return role
  }
  const access = await findBoardAccess(db, boardId)
  return access && access !== 'PRIVATE' ? 'VIEWER' : null
}

export async function findBoardAccess(
  db: Pick<PrismaClient, 'board'>,
  boardId: string,
) {
  const board = await db.board.findFirst({
    where: { id: boardId, deletedAt: null },
    select: { access: true },
  })
  return board?.access ?? null
}

export function requireBoardRole(
  db: PrismaClient,
  ...allowedRoles: BoardRole[]
): RequestHandler {
  return async (req, res, next) => {
    const user = getCurrentUser(res)
    const boardId = boardIdSchema.safeParse(req.params.boardId)
    if (!boardId.success)
      throw new HttpError(400, 'INVALID_BOARD', 'Invalid board ID.')
    const role = await findBoardRole(db, boardId.data, user.id)
    if (!role) throw new HttpError(404, 'BOARD_NOT_FOUND', 'Board not found.')
    if (!allowedRoles.includes(role))
      throw new HttpError(
        403,
        'FORBIDDEN',
        'This action requires a different board role.',
      )
    next()
  }
}
