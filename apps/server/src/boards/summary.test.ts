import { describe, expect, it } from 'vitest'
import { toSummary, type SummaryRow } from './summary.js'

const ownerId = '3f1c4c8e-2f6b-4a1e-9a3d-2b6f0f6d1a11'
const boardId = '53d825f5-f8a7-4d3b-ad14-6b564f81b6e2'

function row(overrides: Partial<SummaryRow> = {}): SummaryRow {
  return {
    id: boardId,
    title: 'Discovery',
    access: 'PRIVATE',
    ownerId,
    createdAt: new Date('2026-12-21T10:00:00.000Z'),
    updatedAt: new Date('2026-12-21T10:05:00.000Z'),
    deletedAt: null,
    thumbnailUpdatedAt: null,
    owner: { id: ownerId, displayName: 'Owner', email: 'owner@example.test' },
    members: [],
    favourites: [],
    ...overrides,
  }
}

describe('board summary', () => {
  it('resolves the owner role and favourite flag for the owner', () => {
    expect(
      toSummary(row({ favourites: [{ userId: ownerId }] }), {
        userId: ownerId,
      }),
    ).toMatchObject({
      role: 'OWNER',
      access: 'PRIVATE',
      isOwner: true,
      isMember: true,
      isFavourite: true,
    })
  })

  it('resolves member roles from board membership', () => {
    expect(
      toSummary(row({ members: [{ role: 'EDITOR' }] }), {
        userId: 'a3d4c8e2-2f6b-4a1e-9a3d-2b6f0f6d1a99',
      }),
    ).toMatchObject({ role: 'EDITOR', isOwner: false, isMember: true })
  })

  it('admits anonymous viewers to link and public boards only', () => {
    expect(
      toSummary(row({ access: 'LINK' }), { role: 'VIEWER' }),
    ).toMatchObject({
      role: 'VIEWER',
      isOwner: false,
      isMember: false,
      isFavourite: false,
    })
    expect(() => toSummary(row({ access: 'PRIVATE' }), {})).toThrow(
      /Board not found/,
    )
  })

  it('keeps a signed-in stranger out of private boards', () => {
    expect(() =>
      toSummary(row(), { userId: 'a3d4c8e2-2f6b-4a1e-9a3d-2b6f0f6d1a99' }),
    ).toThrow(/Board not found/)
  })
})
