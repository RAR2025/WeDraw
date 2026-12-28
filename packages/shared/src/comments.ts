import { z } from 'zod'
import { boardIdSchema } from './api.js'

export const commentIdSchema = z.uuid()

export const commentBodySchema = z
  .string()
  .trim()
  .min(1, 'Write a comment first.')
  .max(4000, 'Keep comments under 4000 characters.')

export const commentAxisSchema = z.number().finite().min(-1e8).max(1e8)

export const commentAuthorSchema = z.object({
  id: z.uuid(),
  name: z.string().min(1).max(160),
})
export type CommentAuthor = z.infer<typeof commentAuthorSchema>

export const commentSchema = z.object({
  id: commentIdSchema,
  boardId: boardIdSchema,
  parentId: commentIdSchema.nullable(),
  author: commentAuthorSchema,
  elementId: z.uuid().nullable(),
  anchorX: commentAxisSchema.nullable(),
  anchorY: commentAxisSchema.nullable(),
  body: z.string(),
  resolvedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  replies: z.array(
    z.object({
      id: commentIdSchema,
      boardId: boardIdSchema,
      parentId: commentIdSchema,
      author: commentAuthorSchema,
      elementId: z.null(),
      anchorX: z.null(),
      anchorY: z.null(),
      body: z.string(),
      resolvedAt: z.null(),
      createdAt: z.iso.datetime(),
      updatedAt: z.iso.datetime(),
    }),
  ),
})
export type CommentThread = z.infer<typeof commentSchema>

export const commentListResponseSchema = z.object({
  data: z.object({ items: z.array(commentSchema) }),
  requestId: z.uuid(),
})
export type CommentListResponse = z.infer<typeof commentListResponseSchema>

export const createCommentRequestSchema = z
  .object({
    body: commentBodySchema,
    parentId: commentIdSchema.optional(),
    elementId: z.uuid().nullish(),
    anchorX: commentAxisSchema.nullish(),
    anchorY: commentAxisSchema.nullish(),
  })
  .superRefine((value, context) => {
    if (value.parentId !== undefined) return
    const hasX = value.anchorX !== undefined && value.anchorX !== null
    const hasY = value.anchorY !== undefined && value.anchorY !== null
    if (hasX !== hasY) {
      context.addIssue({
        code: 'custom',
        path: ['anchorX'],
        message: 'A canvas anchor needs both coordinates.',
      })
    }
    if (!value.elementId && !hasX && !hasY) {
      context.addIssue({
        code: 'custom',
        path: ['elementId'],
        message: 'Pin the comment to an element or canvas position.',
      })
    }
    if (value.elementId && (!hasX || !hasY)) {
      context.addIssue({
        code: 'custom',
        path: ['anchorX'],
        message: 'Element comments need a fallback position.',
      })
    }
  })
export type CreateCommentRequest = z.input<typeof createCommentRequestSchema>

export const createReplyRequestSchema = z.object({
  body: commentBodySchema,
})
export type CreateReplyRequest = z.infer<typeof createReplyRequestSchema>

export const updateCommentRequestSchema = z.object({
  resolved: z.boolean(),
})
export type UpdateCommentRequest = z.infer<typeof updateCommentRequestSchema>

export const commentResponseSchema = z.object({
  data: commentSchema,
  requestId: z.uuid(),
})
export type CommentResponse = z.infer<typeof commentResponseSchema>
