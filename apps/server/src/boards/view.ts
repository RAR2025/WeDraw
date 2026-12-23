import type { BoardResponse } from '@wedraw/shared'
import { Router } from 'express'
import { boardIdFrom, requestId } from '../http-utils.js'
import { HttpError } from '../http-error.js'
import {
  optionalAuthenticate,
  type IdentityOptions,
} from '../identity/authentication.js'
import { summarySelect, toSummary } from './summary.js'

// Mounted before the global authentication middleware so link and public
// boards can be opened without an account, in view-only mode.
export function createBoardViewRouter(identity: IdentityOptions) {
  const { db } = identity
  const router = Router()

  router.get('/:boardId', optionalAuthenticate(identity), async (req, res) => {
    const user: { id: string } | undefined = res.locals.currentUser
    const boardId = boardIdFrom(req)
    const viewerId = user?.id ?? '00000000-0000-0000-0000-000000000000'
    const board = await db.board.findFirst({
      where: { id: boardId, deletedAt: null },
      select: summarySelect(viewerId),
    })
    if (!board) throw new HttpError(404, 'BOARD_NOT_FOUND', 'Board not found.')
    const role = board.access === 'PRIVATE' ? undefined : ('VIEWER' as const)
    const body: BoardResponse = {
      data: toSummary(board, { userId: user?.id, role }),
      requestId: requestId(res),
    }
    res.set('Cache-Control', 'no-store').json(body)
  })

  return router
}
