import type { PrismaClient } from '../database/prisma.js'
import express, { Router } from 'express'
import { boardIdFrom } from '../http-utils.js'
import { HttpError } from '../http-error.js'
import { findBoardReadRole } from './authorization.js'
import {
  optionalAuthenticate,
  type IdentityOptions,
} from '../identity/authentication.js'
import { requireBoardRole } from './authorization.js'

export const MAX_THUMBNAIL_BYTES = 256 * 1024
const MAX_THUMBNAIL_DIMENSION = 1024
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

export function isValidPngThumbnail(value: unknown): value is Buffer {
  if (!Buffer.isBuffer(value) || value.length < 24) return false
  if (value.length > MAX_THUMBNAIL_BYTES) return false
  for (let index = 0; index < PNG_SIGNATURE.length; index += 1) {
    if (value[index] !== PNG_SIGNATURE[index]) return false
  }
  if (value.readUInt32BE(8) !== 13) return false
  if (value.subarray(12, 16).toString('ascii') !== 'IHDR') return false
  const width = value.readUInt32BE(16)
  const height = value.readUInt32BE(20)
  return (
    width >= 1 &&
    width <= MAX_THUMBNAIL_DIMENSION &&
    height >= 1 &&
    height <= MAX_THUMBNAIL_DIMENSION
  )
}

export function createThumbnailReadRouter(identity: IdentityOptions) {
  const { db } = identity
  const router = Router()

  router.get(
    '/:boardId/thumbnail',
    optionalAuthenticate(identity),
    async (req, res) => {
      const boardId = boardIdFrom(req)
      const user = res.locals.currentUser as { id: string } | undefined
      const role = await findBoardReadRole(db, boardId, user?.id)
      if (!role) throw new HttpError(404, 'BOARD_NOT_FOUND', 'Board not found.')
      const board = await db.board.findFirst({
        where: { id: boardId, deletedAt: null },
        select: { thumbnail: true, thumbnailUpdatedAt: true },
      })
      if (!board?.thumbnail || !board.thumbnailUpdatedAt) {
        throw new HttpError(
          404,
          'THUMBNAIL_NOT_FOUND',
          'This board has no preview yet.',
        )
      }
      res
        .set('Content-Type', 'image/png')
        .set('Content-Length', String(board.thumbnail.length))
        .set('Cache-Control', 'private, max-age=0, must-revalidate')
        .set(
          'ETag',
          '"' + board.thumbnailUpdatedAt.getTime().toString(16) + '"',
        )
        .send(Buffer.from(board.thumbnail))
    },
  )

  return router
}

export function createThumbnailWriteRouter(identity: IdentityOptions) {
  const { db } = identity
  const router = Router()

  router.put(
    '/:boardId/thumbnail',
    requireBoardRole(db, 'OWNER', 'EDITOR'),
    express.raw({ type: 'image/png', limit: MAX_THUMBNAIL_BYTES }),
    async (req, res) => {
      const boardId = boardIdFrom(req)
      if (!isValidPngThumbnail(req.body)) {
        throw new HttpError(
          400,
          'INVALID_THUMBNAIL',
          'Upload a PNG preview up to 256 KB and 1024 pixels per side.',
        )
      }
      const updated = await db.$executeRaw`
        UPDATE boards
        SET thumbnail = ${new Uint8Array(req.body)},
            thumbnail_updated_at = NOW()
        WHERE id = ${boardId}::uuid AND deleted_at IS NULL
      `
      if (updated === 0) {
        throw new HttpError(404, 'BOARD_NOT_FOUND', 'Board not found.')
      }
      res.status(204).end()
    },
  )

  return router
}

export type ThumbnailDb = Pick<PrismaClient, 'board'>
