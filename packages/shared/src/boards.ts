import { z } from 'zod'
import { boardIdSchema, boardRoleSchema } from './api.js'

export const boardTitleSchema = z
  .string()
  .trim()
  .min(1, 'Give the board a name.')
  .max(160, 'Keep the name under 160 characters.')

export const boardSortSchema = z.enum(['updatedAt', 'createdAt', 'title'])
export type BoardSort = z.infer<typeof boardSortSchema>

export const boardOrderSchema = z.enum(['asc', 'desc'])
export type BoardOrder = z.infer<typeof boardOrderSchema>

export const boardFilterSchema = z.enum([
  'all',
  'owned',
  'shared',
  'favourite',
  'recent',
  'trash',
])
export type BoardFilter = z.infer<typeof boardFilterSchema>

export const boardAccessSchema = z.enum(['PRIVATE', 'LINK', 'PUBLIC'])
export type BoardAccess = z.infer<typeof boardAccessSchema>

export const boardAccessDescriptions: Record<BoardAccess, string> = {
  PRIVATE: 'Only people you invite can open this board.',
  LINK: 'Anyone with the link can open it in view-only mode.',
  PUBLIC: 'Anyone with the link can view it, and it appears in Explore.',
}

export const boardListQuerySchema = z.object({
  filter: boardFilterSchema.default('all'),
  search: z.string().trim().max(160).default(''),
  sort: boardSortSchema.default('updatedAt'),
  order: boardOrderSchema.optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(24),
})
export type BoardListQuery = z.infer<typeof boardListQuerySchema>
export type BoardListQueryInput = z.input<typeof boardListQuerySchema>

export const boardOwnerSchema = z.object({
  id: z.uuid(),
  displayName: z.string().nullable(),
  email: z.string().nullable(),
})
export type BoardOwner = z.infer<typeof boardOwnerSchema>

export const boardSummarySchema = z.object({
  id: boardIdSchema,
  title: z.string(),
  role: boardRoleSchema,
  access: boardAccessSchema,
  isOwner: z.boolean(),
  isMember: z.boolean(),
  isFavourite: z.boolean(),
  owner: boardOwnerSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  deletedAt: z.iso.datetime().nullable(),
  hasThumbnail: z.boolean(),
  thumbnailUpdatedAt: z.iso.datetime().nullable(),
})
export type BoardSummary = z.infer<typeof boardSummarySchema>

export const publicBoardListQuerySchema = z.object({
  search: z.string().trim().max(160).default(''),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(24),
})
export type PublicBoardListQuery = z.infer<typeof publicBoardListQuerySchema>
export type PublicBoardListQueryInput = z.input<
  typeof publicBoardListQuerySchema
>

export const publicBoardSummarySchema = z.object({
  id: boardIdSchema,
  title: z.string(),
  ownerName: z.string().nullable(),
  updatedAt: z.iso.datetime(),
  hasThumbnail: z.boolean(),
  thumbnailUpdatedAt: z.iso.datetime().nullable(),
})
export type PublicBoardSummary = z.infer<typeof publicBoardSummarySchema>

export const publicBoardListResponseSchema = z.object({
  data: z.object({
    items: z.array(publicBoardSummarySchema),
    page: z.number().int(),
    pageSize: z.number().int(),
    total: z.number().int(),
    totalPages: z.number().int(),
  }),
  requestId: z.uuid(),
})
export type PublicBoardListResponse = z.infer<
  typeof publicBoardListResponseSchema
>

export const boardListResponseSchema = z.object({
  data: z.object({
    items: z.array(boardSummarySchema),
    page: z.number().int(),
    pageSize: z.number().int(),
    total: z.number().int(),
    totalPages: z.number().int(),
  }),
  requestId: z.uuid(),
})
export type BoardListResponse = z.infer<typeof boardListResponseSchema>

export const boardResponseSchema = z.object({
  data: boardSummarySchema,
  requestId: z.uuid(),
})
export type BoardResponse = z.infer<typeof boardResponseSchema>

export const createBoardRequestSchema = z.object({ title: boardTitleSchema })
export type CreateBoardRequest = z.infer<typeof createBoardRequestSchema>

export const updateBoardRequestSchema = createBoardRequestSchema
export type UpdateBoardRequest = z.infer<typeof updateBoardRequestSchema>

export const updateBoardAccessRequestSchema = z.object({
  access: boardAccessSchema,
})
export type UpdateBoardAccessRequest = z.infer<
  typeof updateBoardAccessRequestSchema
>

export const favouriteBoardRequestSchema = z.object({
  favourite: z.boolean(),
})
export type FavouriteBoardRequest = z.infer<typeof favouriteBoardRequestSchema>

export const boardParamsSchema = z.object({ boardId: boardIdSchema })

export const TRASH_RETENTION_MS = 30 * 24 * 60 * 60 * 1000

export const permanentDeleteBoardsRequestSchema = z.object({
  boardIds: z
    .array(boardIdSchema)
    .min(1)
    .max(50)
    .transform((ids) => [...new Set(ids.map((id) => id.toLowerCase()))]),
})
