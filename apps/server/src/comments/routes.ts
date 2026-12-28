import type { PrismaClient } from '../database/prisma.js'
import type { CommentThread } from '@wedraw/shared'
import {
  createCommentRequestSchema,
  createReplyRequestSchema,
  updateCommentRequestSchema,
  type CommentListResponse,
  type CommentResponse,
} from '@wedraw/shared'
import { Router } from 'express'
import { z } from 'zod'
import { HttpError } from '../http-error.js'
import { boardIdFrom, parseInput, requestId } from '../http-utils.js'
import {
  authenticate,
  getCurrentUser,
  optionalAuthenticate,
  type IdentityOptions,
} from '../identity/authentication.js'
import { findBoardReadRole, requireBoardRole } from '../boards/authorization.js'

type Db = PrismaClient

type CommentAuthorRow = {
  id: string
  displayName: string | null
  email: string | null
}

type CommentRow = {
  id: string
  boardId: string
  parentId: string | null
  elementId: string | null
  anchorX: number | null
  anchorY: number | null
  body: string
  resolvedAt: Date | null
  createdAt: Date
  updatedAt: Date
  author: CommentAuthorRow
}

const authorSelect = {
  select: { id: true, displayName: true, email: true },
}

const replySelect = {
  id: true,
  boardId: true,
  parentId: true,
  elementId: true,
  anchorX: true,
  anchorY: true,
  body: true,
  resolvedAt: true,
  createdAt: true,
  updatedAt: true,
  author: authorSelect,
}

const threadSelect = {
  ...replySelect,
  replies: {
    orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }],
    select: replySelect,
  },
}

function authorName(author: CommentAuthorRow) {
  const displayName = author.displayName?.trim()
  if (displayName) return displayName.slice(0, 160)
  const local = author.email?.split('@')[0]?.trim()
  return (local || 'Member').slice(0, 160)
}

function authorSummary(author: CommentAuthorRow) {
  return { id: author.id, name: authorName(author) }
}

function toThread(row: CommentRow & { replies?: CommentRow[] }): CommentThread {
  return {
    id: row.id,
    boardId: row.boardId,
    parentId: row.parentId,
    author: authorSummary(row.author),
    elementId: row.elementId,
    anchorX: row.anchorX,
    anchorY: row.anchorY,
    body: row.body,
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    replies: (row.replies ?? []).map((reply) => ({
      id: reply.id,
      boardId: reply.boardId,
      parentId: reply.parentId ?? row.id,
      author: authorSummary(reply.author),
      elementId: null,
      anchorX: null,
      anchorY: null,
      body: reply.body,
      resolvedAt: null,
      createdAt: reply.createdAt.toISOString(),
      updatedAt: reply.updatedAt.toISOString(),
    })),
  }
}

function commentIdFrom(value: unknown) {
  const parsed = z.uuid().safeParse(value)
  if (!parsed.success)
    throw new HttpError(400, 'INVALID_COMMENT', 'Invalid comment ID.')
  return parsed.data
}

async function findThread(db: Db, boardId: string, commentId: string) {
  const thread = await db.comment.findUnique({
    where: { boardId_id: { boardId, id: commentId } },
    select: threadSelect,
  })
  if (!thread)
    throw new HttpError(404, 'COMMENT_NOT_FOUND', 'Comment not found.')
  return toThread(thread)
}

async function requireReadableBoard(
  db: Db,
  boardId: string,
  userId: string | undefined,
) {
  const role = await findBoardReadRole(db, boardId, userId)
  if (!role) throw new HttpError(404, 'BOARD_NOT_FOUND', 'Board not found.')
  return role
}

export function createCommentRouter(identity: IdentityOptions) {
  const { db } = identity
  const router = Router()

  router.get(
    '/:boardId/comments',
    optionalAuthenticate(identity),
    async (req, res) => {
      const boardId = boardIdFrom(req)
      const user = res.locals.currentUser as { id: string } | undefined
      await requireReadableBoard(db, boardId, user?.id)
      const rows = await db.comment.findMany({
        where: { boardId, parentId: null },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: threadSelect,
      })
      const body: CommentListResponse = {
        data: { items: rows.map((row) => toThread(row)) },
        requestId: requestId(res),
      }
      res.set('Cache-Control', 'no-store').json(body)
    },
  )

  router.post(
    '/:boardId/comments',
    authenticate(identity),
    requireBoardRole(db, 'OWNER', 'EDITOR'),
    async (req, res) => {
      const user = getCurrentUser(res)
      const boardId = boardIdFrom(req)
      const input = parseInput(createCommentRequestSchema, req.body)
      let threadId: string
      if (input.parentId) {
        const parent = await db.comment.findUnique({
          where: { boardId_id: { boardId, id: input.parentId } },
          select: { id: true, parentId: true },
        })
        if (!parent)
          throw new HttpError(404, 'COMMENT_NOT_FOUND', 'Comment not found.')
        if (parent.parentId)
          throw new HttpError(
            400,
            'INVALID_REPLY',
            'Replies can only be added to a comment thread.',
          )
        await db.comment.create({
          data: {
            boardId,
            parentId: parent.id,
            authorId: user.id,
            body: input.body,
          },
        })
        threadId = parent.id
      } else {
        const created = await db.comment.create({
          data: {
            boardId,
            authorId: user.id,
            elementId: input.elementId ?? null,
            anchorX: input.anchorX ?? null,
            anchorY: input.anchorY ?? null,
            body: input.body,
          },
          select: { id: true },
        })
        threadId = created.id
      }
      const body: CommentResponse = {
        data: await findThread(db, boardId, threadId),
        requestId: requestId(res),
      }
      res.status(201).set('Cache-Control', 'no-store').json(body)
    },
  )

  router.post(
    '/:boardId/comments/:commentId/replies',
    authenticate(identity),
    requireBoardRole(db, 'OWNER', 'EDITOR'),
    async (req, res) => {
      const user = getCurrentUser(res)
      const boardId = boardIdFrom(req)
      const commentId = commentIdFrom(req.params.commentId)
      const input = parseInput(createReplyRequestSchema, req.body)
      const parent = await db.comment.findUnique({
        where: { boardId_id: { boardId, id: commentId } },
        select: { id: true, parentId: true },
      })
      if (!parent)
        throw new HttpError(404, 'COMMENT_NOT_FOUND', 'Comment not found.')
      if (parent.parentId)
        throw new HttpError(
          400,
          'INVALID_REPLY',
          'Replies can only be added to a comment thread.',
        )
      await db.comment.create({
        data: {
          boardId,
          parentId: parent.id,
          authorId: user.id,
          body: input.body,
        },
      })
      const body: CommentResponse = {
        data: await findThread(db, boardId, parent.id),
        requestId: requestId(res),
      }
      res.status(201).set('Cache-Control', 'no-store').json(body)
    },
  )

  router.patch(
    '/:boardId/comments/:commentId',
    authenticate(identity),
    requireBoardRole(db, 'OWNER', 'EDITOR'),
    async (req, res) => {
      const boardId = boardIdFrom(req)
      const commentId = commentIdFrom(req.params.commentId)
      const input = parseInput(updateCommentRequestSchema, req.body)
      const existing = await db.comment.findUnique({
        where: { boardId_id: { boardId, id: commentId } },
        select: { id: true, parentId: true, resolvedAt: true },
      })
      if (!existing)
        throw new HttpError(404, 'COMMENT_NOT_FOUND', 'Comment not found.')
      if (existing.parentId)
        throw new HttpError(
          400,
          'INVALID_COMMENT',
          'Only a comment thread can be resolved or reopened.',
        )
      if (Boolean(existing.resolvedAt) !== input.resolved) {
        await db.comment.update({
          where: { boardId_id: { boardId, id: commentId } },
          data: { resolvedAt: input.resolved ? new Date() : null },
        })
      }
      const body: CommentResponse = {
        data: await findThread(db, boardId, commentId),
        requestId: requestId(res),
      }
      res.set('Cache-Control', 'no-store').json(body)
    },
  )

  return router
}
