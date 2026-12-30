import { z } from 'zod'
import { boardIdSchema } from './api.js'

export const versionIdSchema = z.uuid()

export const versionKindSchema = z.enum([
  'MANUAL',
  'AUTOMATIC',
  'RESTORE',
  'BACKUP',
])
export type VersionKind = z.infer<typeof versionKindSchema>

export const versionCreatorSchema = z.object({
  id: z.uuid(),
  name: z.string().min(1).max(160),
})
export type VersionCreator = z.infer<typeof versionCreatorSchema>

export const boardVersionSummarySchema = z.object({
  id: versionIdSchema,
  boardId: boardIdSchema,
  label: z.string().nullable(),
  kind: versionKindSchema,
  creator: versionCreatorSchema,
  sourceGeneration: z.int().positive(),
  sourceSeq: z.int().nonnegative(),
  restoredFromId: versionIdSchema.nullable(),
  isCurrent: z.boolean(),
  createdAt: z.iso.datetime(),
})
export type BoardVersionSummary = z.infer<typeof boardVersionSummarySchema>

export const boardVersionListResponseSchema = z.object({
  data: z.object({ items: z.array(boardVersionSummarySchema) }),
  requestId: z.uuid(),
})
export type BoardVersionListResponse = z.infer<
  typeof boardVersionListResponseSchema
>

export const createVersionRequestSchema = z.object({
  label: z
    .string()
    .trim()
    .min(1, 'Give this version a name.')
    .max(160, 'Keep the version name under 160 characters.'),
})
export type CreateVersionRequest = z.infer<typeof createVersionRequestSchema>

export const boardVersionResponseSchema = z.object({
  data: boardVersionSummarySchema,
  requestId: z.uuid(),
})
export type BoardVersionResponse = z.infer<typeof boardVersionResponseSchema>

export const restoreVersionResponseSchema = z.object({
  data: z.object({
    boardId: boardIdSchema,
    generation: z.int().positive(),
    versionId: z.uuid(),
    preservedVersionId: z.uuid(),
  }),
  requestId: z.uuid(),
})
export type RestoreVersionResponse = z.infer<
  typeof restoreVersionResponseSchema
>
