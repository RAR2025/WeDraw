import { z } from 'zod'
import { boardIdSchema, boardRoleSchema } from './api.js'

export const COLLABORATION_PROTOCOL_VERSION = 2

// Reserved for the durable update stream in Phase 7.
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

export const COLLAB_SOCKET_PATH = '/api/v1/collaboration'
export const MAX_COLLAB_FRAME = 2 * 1024 * 1024
export const COLLAB_HEARTBEAT_MS = 15_000

// Binary message IDs follow the y-websocket convention.
export const SYNC = 0
export const AWARENESS = 1
export const DURABLE_UPDATE = 4

export const collaborationAuthSchema = z.strictObject({
  type: z.literal('authenticate'),
  version: z.literal(COLLABORATION_PROTOCOL_VERSION),
  boardId: boardIdSchema,
  token: z
    .string()
    .regex(/^[A-Za-z0-9._-]{1,8192}$/)
    .optional(),
  clientId: z.int().min(0).max(0xffffffff),
  generation: z.int().nonnegative().optional(),
})

export const collaborationCursorSchema = z.object({
  x: z.number().min(-1e8).max(1e8),
  y: z.number().min(-1e8).max(1e8),
})

export const collaboratorSchema = z.object({
  userId: z.uuid(),
  name: z.string().min(1).max(160),
  color: z.string().regex(/^#[0-9a-f]{6}$/),
  cursor: collaborationCursorSchema.nullable(),
})

export const collaborationControlSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('heartbeat') }),
  collaborationReceiptSchema,
  z.object({
    type: z.literal('save-failed'),
    clientUpdateId: z.uuid(),
    retryable: z.boolean(),
  }),
  z.object({
    type: z.literal('ready'),
    generation: z.int().nonnegative(),
    role: boardRoleSchema,
    user: collaboratorSchema.omit({ cursor: true }),
  }),
])

export type Collaborator = z.infer<typeof collaboratorSchema>
