import { z } from 'zod'
import { boardIdSchema } from './api.js'

export const COLLABORATION_PROTOCOL_VERSION = 1

// Control metadata only. Binary encoding and transport are implemented in Phase 6.
const room = z.object({
  version: z.literal(COLLABORATION_PROTOCOL_VERSION),
  boardId: boardIdSchema,
  generation: z.int().nonnegative(),
})

export const collaborationClientEnvelopeSchema = z.discriminatedUnion('type', [
  room.extend({ type: z.literal('sync-request') }),
  room.extend({ type: z.literal('document-update'), clientUpdateId: z.uuid() }),
  room.extend({ type: z.literal('awareness-update') }),
])
export type CollaborationClientEnvelope = z.infer<
  typeof collaborationClientEnvelopeSchema
>

export const collaborationReceiptSchema = room.extend({
  type: z.literal('durable-receipt'),
  clientUpdateId: z.uuid(),
  sequence: z.int().positive(),
})
export type CollaborationReceipt = z.infer<typeof collaborationReceiptSchema>
