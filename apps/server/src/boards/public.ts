import type { Prisma } from '../database/prisma.js'
import {
  publicBoardListQuerySchema,
  type PublicBoardListResponse,
} from '@wedraw/shared'
import { Router } from 'express'
import { parseInput, requestId } from '../http-utils.js'
import type { IdentityOptions } from '../identity/authentication.js'

// Unauthenticated discovery of boards whose owner made them public.
export function createPublicBoardRouter(identity: IdentityOptions) {
  const { db } = identity
  const router = Router()

  router.get('/boards', async (req, res) => {
    const query = parseInput(publicBoardListQuerySchema, req.query)
    const where: Prisma.BoardWhereInput = {
      access: 'PUBLIC',
      deletedAt: null,
      ...(query.search
        ? { title: { contains: query.search, mode: 'insensitive' } }
        : {}),
    }
    const [total, rows] = await db.$transaction([
      db.board.count({ where }),
      db.board.findMany({
        where,
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        select: {
          id: true,
          title: true,
          updatedAt: true,
          thumbnailUpdatedAt: true,
          owner: { select: { displayName: true } },
        },
      }),
    ])
    const body: PublicBoardListResponse = {
      data: {
        items: rows.map((row) => ({
          id: row.id,
          title: row.title,
          ownerName: row.owner.displayName,
          updatedAt: row.updatedAt.toISOString(),
          hasThumbnail: row.thumbnailUpdatedAt !== null,
          thumbnailUpdatedAt: row.thumbnailUpdatedAt?.toISOString() ?? null,
        })),
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages: Math.ceil(total / query.pageSize),
      },
      requestId: requestId(res),
    }
    res.set('Cache-Control', 'no-store').json(body)
  })

  return router
}
