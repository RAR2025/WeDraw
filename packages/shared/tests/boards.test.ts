import { describe, expect, it } from 'vitest'
import {
  boardListQuerySchema,
  boardSummarySchema,
  boardTitleSchema,
  createBoardRequestSchema,
  publicBoardListQuerySchema,
  updateBoardAccessRequestSchema,
} from '../src/boards.js'

describe('board contracts', () => {
  it('fills list query defaults and coerces numeric paging', () => {
    expect(boardListQuerySchema.parse({})).toEqual({
      filter: 'all',
      search: '',
      sort: 'updatedAt',
      page: 1,
      pageSize: 24,
    })
    expect(
      boardListQuerySchema.parse({
        page: '2',
        pageSize: '10',
        filter: 'shared',
      }),
    ).toMatchObject({ page: 2, pageSize: 10, filter: 'shared' })
  })

  it('rejects unknown filters and out-of-range pages', () => {
    expect(
      boardListQuerySchema.safeParse({ filter: 'everything' }).success,
    ).toBe(false)
    expect(boardListQuerySchema.safeParse({ pageSize: '101' }).success).toBe(
      false,
    )
    expect(boardListQuerySchema.safeParse({ page: '0' }).success).toBe(false)
  })

  it('trims titles and enforces the stored length limit', () => {
    expect(boardTitleSchema.parse('  Sprint planning  ')).toBe(
      'Sprint planning',
    )
    expect(boardTitleSchema.safeParse('   ').success).toBe(false)
    expect(boardTitleSchema.safeParse('x'.repeat(161)).success).toBe(false)
    expect(createBoardRequestSchema.safeParse({ title: 'Retro' }).success).toBe(
      true,
    )
    expect(createBoardRequestSchema.safeParse({}).success).toBe(false)
  })

  it('parses a serialized board summary', () => {
    const summary = {
      id: '53d825f5-f8a7-4d3b-ad14-6b564f81b6e2',
      title: 'Discovery',
      role: 'OWNER',
      access: 'PRIVATE',
      isOwner: true,
      isMember: true,
      isFavourite: false,
      owner: {
        id: '3f1c4c8e-2f6b-4a1e-9a3d-2b6f0f6d1a11',
        displayName: null,
        email: 'owner@example.test',
      },
      createdAt: '2026-12-21T10:00:00.000Z',
      updatedAt: '2026-12-21T10:05:00.000Z',
      deletedAt: null,
      hasThumbnail: false,
      thumbnailUpdatedAt: null,
    }
    expect(boardSummarySchema.parse(summary)).toEqual(summary)
    expect(
      boardSummarySchema.safeParse({ ...summary, role: 'ADMIN' }).success,
    ).toBe(false)
    expect(
      boardSummarySchema.safeParse({ ...summary, access: 'EVERYONE' }).success,
    ).toBe(false)
    expect(
      boardSummarySchema.safeParse({ ...summary, updatedAt: 'yesterday' })
        .success,
    ).toBe(false)
  })

  it('validates access updates and public listing queries', () => {
    expect(updateBoardAccessRequestSchema.parse({ access: 'PUBLIC' })).toEqual({
      access: 'PUBLIC',
    })
    expect(
      updateBoardAccessRequestSchema.safeParse({ access: 'open' }).success,
    ).toBe(false)
    expect(publicBoardListQuerySchema.parse({})).toEqual({
      search: '',
      page: 1,
      pageSize: 24,
    })
    expect(
      publicBoardListQuerySchema.parse({ search: ' retro ', page: '2' }),
    ).toMatchObject({ search: 'retro', page: 2 })
  })
})
