import { z } from 'zod'
import { boardIdSchema, boardRoleSchema } from './api.js'

export const assignableBoardRoleSchema = z.enum(['EDITOR', 'VIEWER'])
export type AssignableBoardRole = z.infer<typeof assignableBoardRoleSchema>

export const INVITATION_TOKEN_LENGTH = 43
export const REVOKED_INVITATION_RETENTION_MS = 5 * 24 * 60 * 60 * 1000
export const invitationTokenSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{43}$/, 'Open a valid invitation link and try again.')

export const boardMemberSchema = z.object({
  userId: z.uuid(),
  email: z.string().nullable(),
  displayName: z.string().nullable(),
  role: boardRoleSchema,
  isOwner: z.boolean(),
  joinedAt: z.iso.datetime(),
})
export type BoardMember = z.infer<typeof boardMemberSchema>

export const boardMemberListResponseSchema = z.object({
  data: z.object({ items: z.array(boardMemberSchema) }),
  requestId: z.uuid(),
})
export type BoardMemberListResponse = z.infer<
  typeof boardMemberListResponseSchema
>

export const boardMemberResponseSchema = z.object({
  data: boardMemberSchema,
  requestId: z.uuid(),
})
export type BoardMemberResponse = z.infer<typeof boardMemberResponseSchema>

export const invitationStatusSchema = z.enum([
  'PENDING',
  'ACCEPTED',
  'REVOKED',
  'EXPIRED',
])
export type InvitationStatus = z.infer<typeof invitationStatusSchema>

export const invitationSummarySchema = z.object({
  id: z.uuid(),
  email: z.string().nullable(),
  role: assignableBoardRoleSchema,
  status: invitationStatusSchema,
  expiresAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
  redeemedAt: z.iso.datetime().nullable(),
  revokedAt: z.iso.datetime().nullable(),
})
export type InvitationSummary = z.infer<typeof invitationSummarySchema>

export const invitationListResponseSchema = z.object({
  data: z.object({ items: z.array(invitationSummarySchema) }),
  requestId: z.uuid(),
})
export type InvitationListResponse = z.infer<
  typeof invitationListResponseSchema
>

export const createInvitationRequestSchema = z.object({
  email: z.email().max(320).nullish(),
  role: assignableBoardRoleSchema.default('EDITOR'),
  expiresInHours: z.coerce.number().int().min(1).max(720).default(168),
})
export type CreateInvitationRequest = z.input<
  typeof createInvitationRequestSchema
>

export const createdInvitationResponseSchema = z.object({
  data: z.object({
    invitation: invitationSummarySchema,
    token: invitationTokenSchema,
    inviteUrl: z.url(),
  }),
  requestId: z.uuid(),
})
export type CreatedInvitationResponse = z.infer<
  typeof createdInvitationResponseSchema
>

export const invitationPreviewResponseSchema = z.object({
  data: z.object({
    board: z.object({ id: boardIdSchema, title: z.string() }),
    role: assignableBoardRoleSchema,
    inviter: z.object({
      displayName: z.string().nullable(),
      email: z.string().nullable(),
    }),
    email: z.string().nullable(),
    status: invitationStatusSchema,
    expiresAt: z.iso.datetime(),
  }),
  requestId: z.uuid(),
})
export type InvitationPreviewResponse = z.infer<
  typeof invitationPreviewResponseSchema
>

export const acceptInvitationRequestSchema = z.object({
  token: invitationTokenSchema,
})
export type AcceptInvitationRequest = z.infer<
  typeof acceptInvitationRequestSchema
>

export const acceptInvitationResponseSchema = z.object({
  data: z.object({
    board: z.object({ id: boardIdSchema, title: z.string() }),
    role: boardRoleSchema,
  }),
  requestId: z.uuid(),
})
export type AcceptInvitationResponse = z.infer<
  typeof acceptInvitationResponseSchema
>

export const updateMemberRoleRequestSchema = z.object({
  role: assignableBoardRoleSchema,
})
export type UpdateMemberRoleRequest = z.infer<
  typeof updateMemberRoleRequestSchema
>
