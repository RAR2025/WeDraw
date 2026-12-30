import type { Prisma } from '../database/prisma.js'
import type { BoardRole, BoardSummary } from '@wedraw/shared'
import { HttpError } from '../http-error.js'

export function summarySelect(userId: string) {
  return {
    id: true,
    title: true,
    access: true,
    ownerId: true,
    createdAt: true,
    updatedAt: true,
    deletedAt: true,
    thumbnailUpdatedAt: true,
    owner: { select: { id: true, displayName: true, email: true } },
    members: { where: { userId }, select: { role: true } },
    favourites: { where: { userId }, select: { userId: true } },
  } satisfies Prisma.BoardSelect
}

export type SummaryRow = Prisma.BoardGetPayload<{
  select: ReturnType<typeof summarySelect>
}>

export function toSummary(
  board: SummaryRow,
  viewer: { userId?: string | undefined; role?: BoardRole | undefined },
): BoardSummary {
  const memberRole: BoardRole | undefined =
    viewer.userId && board.ownerId === viewer.userId
      ? 'OWNER'
      : board.members[0]?.role
  const role = memberRole ?? viewer.role
  if (!role) throw new HttpError(404, 'BOARD_NOT_FOUND', 'Board not found.')
  return {
    id: board.id,
    title: board.title,
    role,
    access: board.access,
    isOwner: Boolean(viewer.userId) && board.ownerId === viewer.userId,
    isMember: Boolean(memberRole),
    isFavourite: board.favourites.length > 0,
    owner: board.owner,
    createdAt: board.createdAt.toISOString(),
    updatedAt: board.updatedAt.toISOString(),
    deletedAt: board.deletedAt?.toISOString() ?? null,
    hasThumbnail: board.thumbnailUpdatedAt !== null,
    thumbnailUpdatedAt: board.thumbnailUpdatedAt?.toISOString() ?? null,
  }
}
