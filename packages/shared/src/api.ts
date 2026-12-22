import { z } from 'zod'

export const boardIdSchema = z.uuid()
export type BoardId = z.infer<typeof boardIdSchema>

export const boardRoleSchema = z.enum(['OWNER', 'EDITOR', 'VIEWER'])
export type BoardRole = z.infer<typeof boardRoleSchema>

export type ApiSuccess<T> = { data: T; requestId: string }
export const apiErrorSchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
  requestId: z.uuid(),
})
export type ApiError = z.infer<typeof apiErrorSchema>

export const healthResponseSchema = z.object({
  data: z.object({
    service: z.literal('collabdraw-server'),
    status: z.literal('ok'),
  }),
  requestId: z.uuid(),
})
export type HealthResponse = z.infer<typeof healthResponseSchema>

export type ReadinessResponse = ApiSuccess<{ status: 'ready' }> | ApiError
