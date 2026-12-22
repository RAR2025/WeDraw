import { z } from 'zod'
import { boardIdSchema } from './api.js'

export const versionIdSchema = z.uuid()

export const restoreVersionResponseSchema = z.object({
  data: z.object({
    boardId: boardIdSchema,
    generation: z.int().positive(),
    versionId: z.uuid(),
  }),
  requestId: z.uuid(),
})
export type RestoreVersionResponse = z.infer<
  typeof restoreVersionResponseSchema
>
