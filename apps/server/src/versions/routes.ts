import { Router } from 'express'
import { z } from 'zod'
import {
  createVersionRequestSchema,
  type BoardVersionListResponse,
  type BoardVersionResponse,
  type RestoreVersionResponse,
} from '@wedraw/shared'
import type { BoardAccessEvents } from '../access-events.js'
import { HttpError } from '../http-error.js'
import { boardIdFrom, parseInput, requestId } from '../http-utils.js'
import {
  getCurrentUser,
  optionalAuthenticate,
  type IdentityOptions,
} from '../identity/authentication.js'
import {
  findBoardReadRole,
  requireBoardRole,
} from '../boards/authorization.js'
import {
  createNamedBoardVersion,
  getBoardVersionState,
  listBoardVersions,
  restoreBoardVersion,
} from './service.js'

function versionIdFrom(value: unknown) {
  const parsed = z.uuid().safeParse(value)
  if (!parsed.success)
    throw new HttpError(400, 'INVALID_VERSION', 'Invalid version ID.')
  return parsed.data
}

export function createVersionReadRouter(identity: IdentityOptions) {
  const { db } = identity
  const router = Router()

  router.get(
    '/:boardId/versions',
    optionalAuthenticate(identity),
    async (req, res) => {
      const boardId = boardIdFrom(req)
      const user = res.locals.currentUser as { id: string } | undefined
      const role = await findBoardReadRole(db, boardId, user?.id)
      if (!role)
        throw new HttpError(404, 'BOARD_NOT_FOUND', 'Board not found.')
      const body: BoardVersionListResponse = {
        data: { items: await listBoardVersions(db, boardId) },
        requestId: requestId(res),
      }
      res.set('Cache-Control', 'no-store').json(body)
    },
  )

  router.get(
    '/:boardId/versions/:versionId/state',
    optionalAuthenticate(identity),
    async (req, res) => {
      const boardId = boardIdFrom(req)
      const versionId = versionIdFrom(req.params.versionId)
      const user = res.locals.currentUser as { id: string } | undefined
      const role = await findBoardReadRole(db, boardId, user?.id)
      if (!role)
        throw new HttpError(404, 'BOARD_NOT_FOUND', 'Board not found.')
      const state = await getBoardVersionState(db, boardId, versionId)
      res
        .set('Content-Type', 'application/octet-stream')
        .set('Content-Length', String(state.length))
        .set('Cache-Control', 'no-store')
        .send(state)
    },
  )

  return router
}

export function createVersionRouter(
  identity: IdentityOptions,
  accessEvents?: BoardAccessEvents,
) {
  const { db } = identity
  const router = Router()

  router.post(
    '/:boardId/versions',
    requireBoardRole(db, 'OWNER', 'EDITOR'),
    async (req, res) => {
      const user = getCurrentUser(res)
      const boardId = boardIdFrom(req)
      const input = parseInput(createVersionRequestSchema, req.body)
      const version = await createNamedBoardVersion(
        db,
        boardId,
        user.id,
        input.label,
      )
      const body: BoardVersionResponse = {
        data: version,
        requestId: requestId(res),
      }
      res.status(201).set('Cache-Control', 'no-store').json(body)
    },
  )

  router.post(
    '/:boardId/versions/:versionId/restore',
    requireBoardRole(db, 'OWNER'),
    async (req, res) => {
      const user = getCurrentUser(res)
      const boardId = boardIdFrom(req)
      const versionId = versionIdFrom(req.params.versionId)
      const result = await restoreBoardVersion(
        db,
        boardId,
        versionId,
        user.id,
      )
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
