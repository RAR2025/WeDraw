import { lockBoardDocument } from './sequence.js'
import type { Prisma } from '@prisma/client'
import { deleteSelectedTrash } from './trash.js'
import {
  boardIdSchema,
  boardListQuerySchema,
  createBoardRequestSchema,
  favouriteBoardRequestSchema,
  updateBoardRequestSchema,
  permanentDeleteBoardsRequestSchema,
  TRASH_RETENTION_MS,
  type BoardFilter,
  type BoardListResponse,
  type BoardOrder,
  type BoardResponse,
  type BoardRole,
  type BoardSort,
  type BoardSummary,
} from '@collabdraw/shared'
import { Router, type Request, type Response } from 'express'
import type { z } from 'zod'
import { HttpError } from '../http-error.js'
import {
  authenticate,
  getCurrentUser,
  type IdentityOptions,
} from '../identity/authentication.js'
import { requireBoardRole } from './authorization.js'

function parseInput<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value)
  if (!result.success) {
    throw new HttpError(
      400,
      'INVALID_REQUEST',
      result.error.issues[0]?.message ?? 'Check the request and try again.',
    )
  }
  return result.data
}

function boardIdFrom(req: Request) {
  const result = boardIdSchema.safeParse(req.params.boardId)
  if (!result.success) {
    throw new HttpError(400, 'INVALID_BOARD', 'Invalid board ID.')
  }
  return result.data
}

function requestId(res: Response): string {
  return String(res.locals.requestId)
}

function summarySelect(userId: string) {
  return {
    id: true,
    title: true,
    ownerId: true,
    createdAt: true,
    updatedAt: true,
    deletedAt: true,
    owner: { select: { id: true, displayName: true, email: true } },
    members: { where: { userId }, select: { role: true } },
    favourites: { where: { userId }, select: { userId: true } },
  } satisfies Prisma.BoardSelect
}

type SummaryRow = Prisma.BoardGetPayload<{
  select: ReturnType<typeof summarySelect>
}>

function toSummary(board: SummaryRow, userId: string): BoardSummary {
  const role: BoardRole | undefined =
    board.ownerId === userId ? 'OWNER' : board.members[0]?.role
  if (!role) throw new HttpError(404, 'BOARD_NOT_FOUND', 'Board not found.')
  return {
    id: board.id,
    title: board.title,
    role,
    isOwner: board.ownerId === userId,
    isFavourite: board.favourites.length > 0,
    owner: board.owner,
    createdAt: board.createdAt.toISOString(),
    updatedAt: board.updatedAt.toISOString(),
    deletedAt: board.deletedAt?.toISOString() ?? null,
  }
}

function accessWhere(userId: string): Prisma.BoardWhereInput {
  return {
    OR: [{ ownerId: userId }, { members: { some: { userId } } }],
  }
}

function filterWhere(
  filter: BoardFilter,
  userId: string,
): Prisma.BoardWhereInput {
  switch (filter) {
    case 'trash':
      return { ownerId: userId, deletedAt: { not: null } }
    case 'owned':
      return { ownerId: userId, deletedAt: null }
    case 'shared':
      return {
        ownerId: { not: userId },
        members: { some: { userId } },
        deletedAt: null,
      }
    case 'favourite':
      return {
        favourites: { some: { userId } },
        deletedAt: null,
        ...accessWhere(userId),
      }
    case 'all':
    case 'recent':
      return { deletedAt: null, ...accessWhere(userId) }
  }
}

function orderBoards(
  sort: BoardSort,
  order: BoardOrder | undefined,
): Prisma.BoardOrderByWithRelationInput[] {
  const direction = order ?? (sort === 'title' ? 'asc' : 'desc')
  if (sort === 'title') return [{ title: direction }, { id: 'asc' }]
  if (sort === 'createdAt') return [{ createdAt: direction }, { id: 'asc' }]
  return [{ updatedAt: direction }, { id: 'asc' }]
}

function copyTitle(title: string) {
  const suffix = ' (copy)'
  const base = title.slice(0, 160 - suffix.length).trimEnd() || 'Untitled board'
  return base + suffix
}

function sendBoard(res: Response, board: SummaryRow, userId: string) {
  const body: BoardResponse = {
    data: toSummary(board, userId),
    requestId: requestId(res),
  }
  res.set('Cache-Control', 'no-store').json(body)
}

export function createBoardRouter(identity: IdentityOptions) {
  const { db } = identity
  const router = Router()
  router.use(authenticate(identity))

  router.get('/', async (req, res) => {
    const user = getCurrentUser(res)
    const query = parseInput(boardListQuerySchema, req.query)
    const where: Prisma.BoardWhereInput = {
      AND: [
        filterWhere(query.filter, user.id),
        query.search
          ? { title: { contains: query.search, mode: 'insensitive' } }
          : {},
      ],
    }
    const [total, rows] = await db.$transaction([
      db.board.count({ where }),
      db.board.findMany({
        where,
        orderBy: orderBoards(query.sort, query.order),
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        select: summarySelect(user.id),
      }),
    ])
    const body: BoardListResponse = {
      data: {
        items: rows.map((row) => toSummary(row, user.id)),
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages: Math.ceil(total / query.pageSize),
      },
      requestId: requestId(res),
    }
    res.set('Cache-Control', 'no-store').json(body)
  })

  router.post('/', async (req, res) => {
    const user = getCurrentUser(res)
    const input = parseInput(createBoardRequestSchema, req.body)
    const board = await db.$transaction((tx) =>
      tx.board.create({
        data: { ownerId: user.id, title: input.title },
        select: summarySelect(user.id),
      }),
    )
    res.status(201)
    sendBoard(res, board, user.id)
  })

  router.post(
    '/:boardId/duplicate',
    requireBoardRole(db, 'OWNER', 'EDITOR', 'VIEWER'),
    async (req, res) => {
      const user = getCurrentUser(res)
      const boardId = boardIdFrom(req)
      const copy = await db.$transaction(async (tx) => {
        if (!(await lockBoardDocument(tx, boardId)))
          throw new HttpError(404, 'BOARD_NOT_FOUND', 'Board not found.')
        const source = await tx.board.findFirst({
          where: { id: boardId, deletedAt: null, ...accessWhere(user.id) },
          select: {
            id: true,
            title: true,
            generation: true,
            headSeq: true,
          },
        })
        if (!source) {
          throw new HttpError(404, 'BOARD_NOT_FOUND', 'Board not found.')
        }
        const [snapshot, updates] = await Promise.all([
          tx.boardSnapshot.findUnique({
            where: {
              boardId_generation: {
                boardId: source.id,
                generation: source.generation,
              },
            },
          }),
          tx.boardUpdate.findMany({
            where: { boardId: source.id, generation: source.generation },
            orderBy: { seq: 'asc' },
          }),
        ])
        const created = await tx.board.create({
          data: {
            ownerId: user.id,
            title: copyTitle(source.title),
            generation: source.generation,
            headSeq: source.headSeq,
          },
        })
        if (snapshot) {
          await tx.boardSnapshot.create({
            data: {
              boardId: created.id,
              generation: snapshot.generation,
              throughSeq: snapshot.throughSeq,
              state: snapshot.state,
            },
          })
        }
        if (updates.length > 0) {
          await tx.boardUpdate.createMany({
            data: updates.map((update) => ({
              boardId: created.id,
              generation: update.generation,
              seq: update.seq,
              actorId: update.actorId,
              update: update.update,
              createdAt: update.createdAt,
            })),
          })
        }
        return tx.board.findUniqueOrThrow({
          where: { id: created.id },
          select: summarySelect(user.id),
        })
      })
      res.status(201)
      sendBoard(res, copy, user.id)
    },
  )

  router.post('/trash/permanent-delete', async (req, res) => {
    const user = getCurrentUser(res)
    const { boardIds } = parseInput(
      permanentDeleteBoardsRequestSchema,
      req.body,
    )
    await deleteSelectedTrash(db, user.id, boardIds)
    res.status(204).end()
  })

  router.post('/:boardId/restore', async (req, res) => {
    const user = getCurrentUser(res)
    const boardId = boardIdFrom(req)
    const restored = await db.$transaction(async (tx) => {
      const [board] = await tx.$queryRaw<{ deletedAt: Date | null }[]>`
        SELECT deleted_at AS "deletedAt" FROM boards
        WHERE id = ${boardId}::uuid AND owner_id = ${user.id}::uuid
        FOR UPDATE
      `
      if (!board)
        throw new HttpError(404, 'BOARD_NOT_FOUND', 'Board not found.')
      if (
        board.deletedAt &&
        board.deletedAt.getTime() + TRASH_RETENTION_MS <= Date.now()
      ) {
        throw new HttpError(
          410,
          'TRASH_EXPIRED',
          'This board has expired and can no longer be restored.',
        )
      }
      if (board.deletedAt) {
        return tx.board.update({
          where: { id: boardId },
          data: { deletedAt: null },
          select: summarySelect(user.id),
        })
      }
      return tx.board.findUniqueOrThrow({
        where: { id: boardId },
        select: summarySelect(user.id),
      })
    })
    sendBoard(res, restored, user.id)
  })

  router.put(
    '/:boardId/favourite',
    requireBoardRole(db, 'OWNER', 'EDITOR', 'VIEWER'),
    async (req, res) => {
      const user = getCurrentUser(res)
      const boardId = boardIdFrom(req)
      const input = parseInput(favouriteBoardRequestSchema, req.body)
      if (input.favourite) {
        await db.boardFavourite.upsert({
          where: { boardId_userId: { boardId, userId: user.id } },
          create: { boardId, userId: user.id },
          update: {},
        })
      } else {
        await db.boardFavourite.deleteMany({
          where: { boardId, userId: user.id },
        })
      }
      const board = await db.board.findFirst({
        where: { id: boardId, deletedAt: null },
        select: summarySelect(user.id),
      })
      if (!board) {
        throw new HttpError(404, 'BOARD_NOT_FOUND', 'Board not found.')
      }
      sendBoard(res, board, user.id)
    },
  )

  router.get(
    '/:boardId',
    requireBoardRole(db, 'OWNER', 'EDITOR', 'VIEWER'),
    async (req, res) => {
      const user = getCurrentUser(res)
      const boardId = boardIdFrom(req)
      const board = await db.board.findFirst({
        where: { id: boardId, deletedAt: null },
        select: summarySelect(user.id),
      })
      if (!board) {
        throw new HttpError(404, 'BOARD_NOT_FOUND', 'Board not found.')
      }
      sendBoard(res, board, user.id)
    },
  )

  router.patch('/:boardId', requireBoardRole(db, 'OWNER'), async (req, res) => {
    const user = getCurrentUser(res)
    const boardId = boardIdFrom(req)
    const input = parseInput(updateBoardRequestSchema, req.body)
    const result = await db.board.updateMany({
      where: { id: boardId, deletedAt: null },
      data: { title: input.title },
    })
    if (result.count === 0) {
      throw new HttpError(404, 'BOARD_NOT_FOUND', 'Board not found.')
    }
    const board = await db.board.findUniqueOrThrow({
      where: { id: boardId },
      select: summarySelect(user.id),
    })
    sendBoard(res, board, user.id)
  })

  router.delete(
    '/:boardId',
    requireBoardRole(db, 'OWNER'),
    async (req, res) => {
      const boardId = boardIdFrom(req)
      const result = await db.board.updateMany({
        where: { id: boardId, deletedAt: null },
        data: { deletedAt: new Date() },
      })
      if (result.count === 0) {
        throw new HttpError(404, 'BOARD_NOT_FOUND', 'Board not found.')
      }
      res.status(204).end()
    },
  )

  return router
}
