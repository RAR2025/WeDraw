import type { Invitation, PrismaClient } from '../database/prisma.js'
import type {
  AssignableBoardRole,
  BoardMember,
  BoardRole,
  InvitationStatus,
  InvitationSummary,
} from '@wedraw/shared'
import { HttpError } from '../http-error.js'
import { createInvitationToken, hashInvitationToken } from './tokens.js'

export type UserProfile = {
  id: string
  email: string | null
  displayName: string | null
}

export function invitationStatus(
  invitation: Pick<Invitation, 'expiresAt' | 'redeemedAt' | 'revokedAt'>,
  now = new Date(),
): InvitationStatus {
  if (invitation.revokedAt) return 'REVOKED'
  if (invitation.redeemedAt) return 'ACCEPTED'
  if (invitation.expiresAt <= now) return 'EXPIRED'
  return 'PENDING'
}

export function toInvitationSummary(
  invitation: Invitation,
  now = new Date(),
): InvitationSummary {
  return {
    id: invitation.id,
    email: invitation.email,
    role: invitation.role === 'OWNER' ? 'EDITOR' : invitation.role,
    status: invitationStatus(invitation, now),
    expiresAt: invitation.expiresAt.toISOString(),
    createdAt: invitation.createdAt.toISOString(),
    redeemedAt: invitation.redeemedAt?.toISOString() ?? null,
    revokedAt: invitation.revokedAt?.toISOString() ?? null,
  }
}

function memberDto(
  user: UserProfile,
  role: BoardRole,
  isOwner: boolean,
  joinedAt: Date,
): BoardMember {
  return {
    userId: user.id,
    email: user.email,
    displayName: user.displayName,
    role,
    isOwner,
    joinedAt: joinedAt.toISOString(),
  }
}

export async function listBoardMembers(
  db: PrismaClient,
  boardId: string,
): Promise<BoardMember[]> {
  const board = await db.board.findFirst({
    where: { id: boardId, deletedAt: null },
    select: {
      ownerId: true,
      createdAt: true,
      owner: { select: { id: true, email: true, displayName: true } },
      members: {
        orderBy: { createdAt: 'asc' },
        select: {
          role: true,
          createdAt: true,
          user: { select: { id: true, email: true, displayName: true } },
        },
      },
    },
  })
  if (!board) throw new HttpError(404, 'BOARD_NOT_FOUND', 'Board not found.')
  return [
    memberDto(board.owner, 'OWNER', true, board.createdAt),
    ...board.members.map((member) =>
      memberDto(member.user, member.role, false, member.createdAt),
    ),
  ]
}

export async function listInvitations(db: PrismaClient, boardId: string) {
  const rows = await db.invitation.findMany({
    where: { boardId },
    orderBy: { createdAt: 'desc' },
    take: 100,
  })
  return rows.map((row) => toInvitationSummary(row))
}

export async function createInvitation(
  db: PrismaClient,
  options: {
    boardId: string
    issuerId: string
    email: string | null
    role: AssignableBoardRole
    expiresInHours: number
  },
) {
  const board = await db.board.findFirst({
    where: { id: options.boardId, deletedAt: null },
    select: { id: true, title: true, ownerId: true },
  })
  if (!board) throw new HttpError(404, 'BOARD_NOT_FOUND', 'Board not found.')
  if (board.ownerId !== options.issuerId) {
    throw new HttpError(
      403,
      'FORBIDDEN',
      'Only the board owner can invite people.',
    )
  }
  if (options.email) {
    const existing = await db.user.findFirst({
      where: { email: { equals: options.email, mode: 'insensitive' } },
      select: {
        id: true,
        memberships: {
          where: { boardId: options.boardId },
          select: { userId: true },
        },
      },
    })
    if (
      existing &&
      (existing.id === board.ownerId || existing.memberships.length > 0)
    ) {
      throw new HttpError(
        409,
        'ALREADY_MEMBER',
        'That person already has access to this board.',
      )
    }
  }
  const { token, digest } = createInvitationToken()
  const invitation = await db.invitation.create({
    data: {
      boardId: options.boardId,
      issuerId: options.issuerId,
      role: options.role,
      email: options.email,
      tokenDigest: digest,
      expiresAt: new Date(Date.now() + options.expiresInHours * 60 * 60 * 1000),
    },
  })
  return {
    invitation,
    token,
    board: { id: board.id, title: board.title },
  }
}

export async function revokeInvitation(
  db: PrismaClient,
  boardId: string,
  invitationId: string,
) {
  const invitation = await db.invitation.findFirst({
    where: { id: invitationId, boardId },
  })
  if (!invitation)
    throw new HttpError(404, 'INVITATION_NOT_FOUND', 'Invitation not found.')
  if (invitation.redeemedAt) {
    throw new HttpError(
      409,
      'INVITATION_REDEEMED',
      'This invitation was already accepted.',
    )
  }
  if (invitation.revokedAt) return toInvitationSummary(invitation)
  const revoked = await db.invitation.update({
    where: { id: invitation.id },
    data: { revokedAt: new Date() },
  })
  return toInvitationSummary(revoked)
}

export async function previewInvitation(
  db: PrismaClient,
  token: string,
  user: UserProfile,
) {
  const digest = Buffer.from(hashInvitationToken(token)).toString('hex')
  const [invitation] = await db.$queryRaw<
    {
      id: string
      boardId: string
      role: BoardRole
      email: string | null
      expiresAt: Date
      redeemedAt: Date | null
      revokedAt: Date | null
      boardTitle: string
      boardDeletedAt: Date | null
      issuerDisplayName: string | null
      issuerEmail: string | null
    }[]
  >`
    SELECT i.id, i.board_id AS "boardId", i.role, i.email,
           i.expires_at AS "expiresAt", i.redeemed_at AS "redeemedAt",
           i.revoked_at AS "revokedAt",
           b.title AS "boardTitle", b.deleted_at AS "boardDeletedAt",
           u.display_name AS "issuerDisplayName", u.email AS "issuerEmail"
    FROM invitations i
    JOIN boards b ON b.id = i.board_id
    JOIN users u ON u.id = i.issuer_id
    WHERE i.token_digest = decode(${digest}, 'hex')
  `
  if (!invitation)
    throw new HttpError(404, 'INVITATION_NOT_FOUND', 'Invitation not found.')
  if (invitation.boardDeletedAt)
    throw new HttpError(404, 'BOARD_NOT_FOUND', 'Board not found.')
  const status = invitationStatus(invitation)
  if (status === 'REVOKED')
    throw new HttpError(
      410,
      'INVITATION_REVOKED',
      'This invitation was revoked.',
    )
  if (status === 'ACCEPTED')
    throw new HttpError(
      410,
      'INVITATION_REDEEMED',
      'This invitation was already accepted.',
    )
  if (status === 'EXPIRED')
    throw new HttpError(
      410,
      'INVITATION_EXPIRED',
      'This invitation expired. Ask for a new one.',
    )
  if (
    invitation.email &&
    user.email?.toLowerCase() !== invitation.email.toLowerCase()
  ) {
    throw new HttpError(
      403,
      'INVITATION_EMAIL_MISMATCH',
      'This invitation was sent to a different email address.',
    )
  }
  return {
    board: { id: invitation.boardId, title: invitation.boardTitle },
    role: invitation.role === 'OWNER' ? 'EDITOR' : invitation.role,
    inviter: {
      displayName: invitation.issuerDisplayName,
      email: invitation.issuerEmail,
    },
    email: invitation.email,
    status,
    expiresAt: invitation.expiresAt.toISOString(),
  }
}

export async function acceptInvitation(
  db: PrismaClient,
  token: string,
  user: UserProfile,
) {
  const digest = Buffer.from(hashInvitationToken(token)).toString('hex')
  return db.$transaction(async (tx) => {
    const [invitation] = await tx.$queryRaw<
      {
        id: string
        boardId: string
        role: BoardRole
        email: string | null
        expiresAt: Date
        redeemedAt: Date | null
        revokedAt: Date | null
      }[]
    >`
      SELECT id, board_id AS "boardId", role, email,
             expires_at AS "expiresAt", redeemed_at AS "redeemedAt",
             revoked_at AS "revokedAt"
      FROM invitations
      WHERE token_digest = decode(${digest}, 'hex')
      FOR UPDATE
    `
    if (!invitation)
      throw new HttpError(404, 'INVITATION_NOT_FOUND', 'Invitation not found.')
    if (invitation.revokedAt)
      throw new HttpError(
        410,
        'INVITATION_REVOKED',
        'This invitation was revoked.',
      )
    if (invitation.redeemedAt)
      throw new HttpError(
        410,
        'INVITATION_REDEEMED',
        'This invitation was already accepted.',
      )
    if (invitation.expiresAt <= new Date())
      throw new HttpError(
        410,
        'INVITATION_EXPIRED',
        'This invitation expired. Ask for a new one.',
      )
    if (
      invitation.email &&
      user.email?.toLowerCase() !== invitation.email.toLowerCase()
    ) {
      throw new HttpError(
        403,
        'INVITATION_EMAIL_MISMATCH',
        'This invitation was sent to a different email address.',
      )
    }
    const [board] = await tx.$queryRaw<
      { id: string; title: string; ownerId: string }[]
    >`
      SELECT id, title, owner_id AS "ownerId"
      FROM boards
      WHERE id = ${invitation.boardId}::uuid AND deleted_at IS NULL
      FOR UPDATE
    `
    if (!board) throw new HttpError(404, 'BOARD_NOT_FOUND', 'Board not found.')
    if (board.ownerId === user.id)
      throw new HttpError(
        409,
        'ALREADY_HAS_ACCESS',
        'You already own this board.',
      )
    const existing = await tx.boardMember.findUnique({
      where: { boardId_userId: { boardId: board.id, userId: user.id } },
      select: { role: true },
    })
    const role: BoardRole =
      existing?.role === 'EDITOR' || invitation.role === 'EDITOR'
        ? 'EDITOR'
        : 'VIEWER'
    await tx.boardMember.upsert({
      where: { boardId_userId: { boardId: board.id, userId: user.id } },
      create: { boardId: board.id, userId: user.id, role },
      update: { role },
    })
    await tx.invitation.update({
      where: { id: invitation.id },
      data: { redeemedAt: new Date(), redeemedById: user.id },
    })
    return { board: { id: board.id, title: board.title }, role }
  })
}

export async function updateMemberRole(
  db: PrismaClient,
  boardId: string,
  targetUserId: string,
  role: AssignableBoardRole,
): Promise<{ member: BoardMember; changed: boolean }> {
  const board = await db.board.findFirst({
    where: { id: boardId, deletedAt: null },
    select: { ownerId: true },
  })
  if (!board) throw new HttpError(404, 'BOARD_NOT_FOUND', 'Board not found.')
  if (board.ownerId === targetUserId) {
    throw new HttpError(
      409,
      'OWNER_PROTECTED',
      'The board owner keeps their role. Transfer ownership first.',
    )
  }
  const member = await db.boardMember.findUnique({
    where: { boardId_userId: { boardId, userId: targetUserId } },
    select: {
      role: true,
      createdAt: true,
      user: { select: { id: true, email: true, displayName: true } },
    },
  })
  if (!member)
    throw new HttpError(404, 'MEMBER_NOT_FOUND', 'Board member not found.')
  if (member.role === role)
    return {
      member: memberDto(member.user, member.role, false, member.createdAt),
      changed: false,
    }
  const updated = await db.boardMember.update({
    where: { boardId_userId: { boardId, userId: targetUserId } },
    data: { role },
    select: {
      role: true,
      createdAt: true,
      user: { select: { id: true, email: true, displayName: true } },
    },
  })
  return {
    member: memberDto(updated.user, updated.role, false, updated.createdAt),
    changed: true,
  }
}

export async function removeBoardMember(
  db: PrismaClient,
  options: { boardId: string; requesterId: string; targetUserId: string },
) {
  const { boardId, requesterId, targetUserId } = options
  const board = await db.board.findFirst({
    where: { id: boardId, deletedAt: null },
    select: { ownerId: true },
  })
  if (!board) throw new HttpError(404, 'BOARD_NOT_FOUND', 'Board not found.')
  if (board.ownerId === targetUserId) {
    throw new HttpError(
      409,
      'OWNER_PROTECTED',
      'The board owner cannot be removed or leave. Transfer ownership first.',
    )
  }
  if (targetUserId !== requesterId && board.ownerId !== requesterId) {
    throw new HttpError(
      403,
      'FORBIDDEN',
      'Only the board owner can remove another member.',
    )
  }
  const removed = await db.$transaction(async (tx) => {
    const result = await tx.boardMember.deleteMany({
      where: { boardId, userId: targetUserId },
    })
    if (result.count === 0) return false
    await tx.boardFavourite.deleteMany({
      where: { boardId, userId: targetUserId },
    })
    return true
  })
  if (!removed)
    throw new HttpError(404, 'MEMBER_NOT_FOUND', 'Board member not found.')
}

export async function leaveBoard(
  db: PrismaClient,
  boardId: string,
  userId: string,
) {
  const board = await db.board.findFirst({
    where: { id: boardId, deletedAt: null },
    select: { ownerId: true },
  })
  if (!board) throw new HttpError(404, 'BOARD_NOT_FOUND', 'Board not found.')
  if (board.ownerId === userId) {
    throw new HttpError(
      409,
      'LAST_OWNER',
      'The board owner cannot leave. Transfer ownership or delete the board.',
    )
  }
  const removed = await db.$transaction(async (tx) => {
    const result = await tx.boardMember.deleteMany({
      where: { boardId, userId },
    })
    if (result.count === 0) return false
    await tx.boardFavourite.deleteMany({ where: { boardId, userId } })
    return true
  })
  if (!removed)
    throw new HttpError(404, 'MEMBER_NOT_FOUND', 'Board member not found.')
}
