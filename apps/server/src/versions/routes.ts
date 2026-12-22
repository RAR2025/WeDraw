import { Router } from 'express'
import { z } from 'zod'
import type { RestoreVersionResponse } from '@collabdraw/shared'
import type { BoardAccessEvents } from '../access-events.js'
import { HttpError } from '../http-error.js'
import { boardIdFrom, requestId } from '../http-utils.js'
import {
  getCurrentUser,
  type IdentityOptions,
} from '../identity/authentication.js'
import { requireBoardRole } from '../boards/authorization.js'

export function createVersionRouter(
  identity: IdentityOptions,
  accessEvents?: BoardAccessEvents,
) {
  const { db } = identity
  const router = Router()

  router.post(
    '/:boardId/versions/:versionId/restore',
    requireBoardRole(db, 'OWNER'),
    async (req, res) => {
      const user = getCurrentUser(res)
      const boardId = boardIdFrom(req)
      const versionId = z.uuid().safeParse(req.params.versionId)
      if (!versionId.success)
        throw new HttpError(400, 'INVALID_VERSION', 'Invalid version ID.')

      const result = await db.$transaction(async (tx) => {
        const [board] = await tx.$queryRaw<
          { generation: number; ownerId: string }[]
        >`
          SELECT generation, owner_id AS "ownerId" FROM boards
          WHERE id = ${boardId}::uuid AND deleted_at IS NULL
          FOR UPDATE
        `
        if (!board)
          throw new HttpError(404, 'BOARD_NOT_FOUND', 'Board not found.')
        if (board.ownerId !== user.id)
          throw new HttpError(
            403,
            'FORBIDDEN',
            'Only the board owner can restore a version.',
          )
        const version = await tx.boardVersion.findUnique({
          where: { boardId_id: { boardId, id: versionId.data } },
          select: { id: true, state: true, label: true },
        })
        if (!version)
          throw new HttpError(404, 'VERSION_NOT_FOUND', 'Version not found.')
        const generation = board.generation + 1
        const state = new Uint8Array(version.state)
        await tx.boardSnapshot.upsert({
          where: { boardId_generation: { boardId, generation } },
          create: { boardId, generation, throughSeq: 0, state },
          update: { throughSeq: 0, state },
        })
        await tx.board.update({
          where: { id: boardId },
          data: { generation, headSeq: 0 },
        })
        const restored = await tx.boardVersion.create({
          data: {
            boardId,
            sourceGeneration: generation,
            sourceSeq: 0,
            state,
            creatorId: user.id,
            restoredFromId: version.id,
            label: version.label
              ? ('Restored: ' + version.label).slice(0, 160)
              : 'Restored version',
          },
          select: { id: true },
        })
        return { boardId, generation, versionId: restored.id }
      })
      accessEvents?.notify({ type: 'document-changed', boardId })
      const body: RestoreVersionResponse = {
        data: result,
        requestId: requestId(res),
      }
      res.status(201).set('Cache-Control', 'no-store').json(body)
    },
  )

  return router
}
