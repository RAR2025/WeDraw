import { Router } from 'express'
import { z } from 'zod'
import {
  acceptInvitationRequestSchema,
  createInvitationRequestSchema,
  invitationTokenSchema,
  updateBoardAccessRequestSchema,
  updateMemberRoleRequestSchema,
  type BoardMemberListResponse,
  type BoardMemberResponse,
  type BoardResponse,
  type CreatedInvitationResponse,
  type InvitationListResponse,
  type InvitationPreviewResponse,
  type AcceptInvitationResponse,
} from '@wedraw/shared'
import type { BoardAccessEvents } from '../access-events.js'
import { escapeHtml, type EmailService } from '../email/index.js'
import { HttpError } from '../http-error.js'
import { boardIdFrom, parseInput, requestId } from '../http-utils.js'
import {
  getCurrentUser,
  type IdentityOptions,
} from '../identity/authentication.js'
import { findBoardRole, requireBoardRole } from '../boards/authorization.js'
import { summarySelect, toSummary } from '../boards/summary.js'
import {
  acceptInvitation,
  createInvitation,
  leaveBoard,
  listBoardMembers,
  listInvitations,
  previewInvitation,
  removeBoardMember,
  revokeInvitation,
  toInvitationSummary,
  updateMemberRole,
} from './service.js'

export type SharingOptions = {
  email: EmailService
  accessEvents: BoardAccessEvents
  invitationBaseUrl: string
  invitationTtlHours: number
}

function userIdFrom(value: unknown) {
  const parsed = z.uuid().safeParse(typeof value === 'string' ? value : '')
  if (!parsed.success)
    throw new HttpError(400, 'INVALID_MEMBER', 'Invalid member ID.')
  return parsed.data
}

function invitationIdFrom(value: unknown) {
  const parsed = z.uuid().safeParse(typeof value === 'string' ? value : '')
  if (!parsed.success)
    throw new HttpError(400, 'INVALID_INVITATION', 'Invalid invitation ID.')
  return parsed.data
}

function rolePhrase(role: 'EDITOR' | 'VIEWER') {
  return role === 'EDITOR' ? 'an editor' : 'a viewer'
}

function invitationEmail(options: {
  to: string
  boardTitle: string
  inviterName: string
  role: 'EDITOR' | 'VIEWER'
  inviteUrl: string
  expiresAt: Date
}) {
  const { to, boardTitle, inviterName, role, inviteUrl, expiresAt } = options
  const title = escapeHtml(boardTitle)
  const subject = `You're invited to ${boardTitle} on WeDraw`
  const expires =
    expiresAt.toISOString().replace('T', ' ').slice(0, 16) + ' UTC'
  const text =
    `${inviterName} invited you to collaborate on "${boardTitle}" as ` +
    `${rolePhrase(role)}.\n\nOpen the invitation: ${inviteUrl}\n\n` +
    `This invitation expires ${expires}.`
  const html = `<p style="margin:0 0 12px">${escapeHtml(inviterName)} invited you to collaborate on <strong>${title}</strong> as ${rolePhrase(role)}.</p>
<p style="margin:0 0 16px"><a href="${escapeHtml(inviteUrl)}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#4338ca;color:#ffffff;text-decoration:none;font-weight:600">Open invitation</a></p>
<p style="margin:0;color:#6b7280;font-size:13px">This invitation expires ${escapeHtml(expires)}. If you were not expecting it, you can ignore this email.</p>`
  return { to, subject, text, html }
}

export function createBoardSharingRouter(
  identity: IdentityOptions,
  options: SharingOptions,
) {
  const { db } = identity
  const router = Router()

  router.get(
    '/:boardId/members',
    requireBoardRole(db, 'OWNER', 'EDITOR', 'VIEWER'),
    async (req, res) => {
      const boardId = boardIdFrom(req)
      const body: BoardMemberListResponse = {
        data: { items: await listBoardMembers(db, boardId) },
        requestId: requestId(res),
      }
      res.set('Cache-Control', 'no-store').json(body)
    },
  )

  router.patch('/:boardId/access', requireBoardRole(db, 'OWNER'), async (req, res) => {
    const user = getCurrentUser(res)
    const boardId = boardIdFrom(req)
    const input = parseInput(updateBoardAccessRequestSchema, req.body)
    const result = await db.board.updateMany({
      where: { id: boardId, deletedAt: null },
      data: { access: input.access },
    })
    if (result.count === 0)
      throw new HttpError(404, 'BOARD_NOT_FOUND', 'Board not found.')
    const board = await db.board.findUniqueOrThrow({
      where: { id: boardId },
      select: summarySelect(user.id),
    })
    options.accessEvents.notify({
      type: 'access-changed',
      boardId,
      access: input.access,
    })
    const body: BoardResponse = {
      data: toSummary(board, { userId: user.id }),
      requestId: requestId(res),
    }
    res.set('Cache-Control', 'no-store').json(body)
  })

  router.patch(
    '/:boardId/members/:userId',
    requireBoardRole(db, 'OWNER'),
    async (req, res) => {
      const boardId = boardIdFrom(req)
      const targetUserId = userIdFrom(req.params.userId)
      const input = parseInput(updateMemberRoleRequestSchema, req.body)
      const { member, changed } = await updateMemberRole(
        db,
        boardId,
        targetUserId,
        input.role,
      )
      if (changed)
        options.accessEvents.notify({
          type: 'access-changed',
          boardId,
          userId: targetUserId,
        })
      const body: BoardMemberResponse = {
        data: member,
        requestId: requestId(res),
      }
      res.set('Cache-Control', 'no-store').json(body)
    },
  )

  router.delete('/:boardId/members/:userId', async (req, res) => {
    const user = getCurrentUser(res)
    const boardId = boardIdFrom(req)
    const targetUserId = userIdFrom(req.params.userId)
    const role = await findBoardRole(db, boardId, user.id)
    if (!role) throw new HttpError(404, 'BOARD_NOT_FOUND', 'Board not found.')
    if (targetUserId !== user.id && role !== 'OWNER') {
      throw new HttpError(
        403,
        'FORBIDDEN',
        'Only the board owner can remove another member.',
      )
    }
    await removeBoardMember(db, {
      boardId,
      requesterId: user.id,
      targetUserId,
    })
    options.accessEvents.notify({
      type: 'access-changed',
      boardId,
      userId: targetUserId,
    })
    res.status(204).end()
  })

  router.post('/:boardId/leave', async (req, res) => {
    const user = getCurrentUser(res)
    const boardId = boardIdFrom(req)
    await leaveBoard(db, boardId, user.id)
    options.accessEvents.notify({
      type: 'access-changed',
      boardId,
      userId: user.id,
    })
    res.status(204).end()
  })

  router.get(
    '/:boardId/invitations',
    requireBoardRole(db, 'OWNER'),
    async (req, res) => {
      const boardId = boardIdFrom(req)
      const body: InvitationListResponse = {
        data: { items: await listInvitations(db, boardId) },
        requestId: requestId(res),
      }
      res.set('Cache-Control', 'no-store').json(body)
    },
  )

  router.post(
    '/:boardId/invitations',
    requireBoardRole(db, 'OWNER'),
    async (req, res) => {
      const user = getCurrentUser(res)
      const boardId = boardIdFrom(req)
      const raw = req.body as Record<string, unknown> | undefined
      const input = parseInput(createInvitationRequestSchema, {
        ...(raw && typeof raw === 'object' ? raw : {}),
        expiresInHours: raw?.expiresInHours ?? options.invitationTtlHours,
      })
      const created = await createInvitation(db, {
        boardId,
        issuerId: user.id,
        email: input.email ?? null,
        role: input.role,
        expiresInHours: input.expiresInHours,
      })
      const inviteUrl = new URL(
        '/invite/' + created.token,
        options.invitationBaseUrl,
      ).toString()
      if (input.email) {
        try {
          await options.email.send(
            invitationEmail({
              to: input.email,
              boardTitle: created.board.title,
              inviterName: user.displayName || user.email || 'A teammate',
              role: input.role,
              inviteUrl,
              expiresAt: created.invitation.expiresAt,
            }),
          )
        } catch {
          await revokeInvitation(db, boardId, created.invitation.id).catch(
            () => undefined,
          )
          throw new HttpError(
            502,
            'EMAIL_FAILED',
            'The invitation email could not be sent. Try again.',
          )
        }
      }
      const body: CreatedInvitationResponse = {
        data: {
          invitation: toInvitationSummary(created.invitation),
          token: created.token,
          inviteUrl,
        },
        requestId: requestId(res),
      }
      res.status(201).set('Cache-Control', 'no-store').json(body)
    },
  )

  router.delete(
    '/:boardId/invitations/:invitationId',
    requireBoardRole(db, 'OWNER'),
    async (req, res) => {
      const boardId = boardIdFrom(req)
      const invitationId = invitationIdFrom(req.params.invitationId)
      await revokeInvitation(db, boardId, invitationId)
      res.status(204).end()
    },
  )

  return router
}

export function createInvitationRouter(identity: IdentityOptions) {
  const { db } = identity
  const router = Router()

  router.get('/:token', async (req, res) => {
    const user = getCurrentUser(res)
    const token = parseInput(invitationTokenSchema, req.params.token)
    const body: InvitationPreviewResponse = {
      data: await previewInvitation(db, token, user),
      requestId: requestId(res),
    }
    res.set('Cache-Control', 'no-store').json(body)
  })

  router.post('/accept', async (req, res) => {
    const user = getCurrentUser(res)
    const input = parseInput(acceptInvitationRequestSchema, req.body)
    const body: AcceptInvitationResponse = {
      data: await acceptInvitation(db, input.token, user),
      requestId: requestId(res),
    }
    res.set('Cache-Control', 'no-store').json(body)
  })

  return router
}
