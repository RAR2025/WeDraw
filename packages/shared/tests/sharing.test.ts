import { describe, expect, it } from 'vitest'
import {
  acceptInvitationRequestSchema,
  createInvitationRequestSchema,
  invitationTokenSchema,
  updateMemberRoleRequestSchema,
} from '../src/sharing.js'

const token = 'A'.repeat(43)

describe('sharing contracts', () => {
  it('applies invitation defaults and normalizes optional input', () => {
    expect(createInvitationRequestSchema.parse({})).toEqual({
      role: 'EDITOR',
      expiresInHours: 168,
    })
    expect(
      createInvitationRequestSchema.parse({
        email: 'person@example.test',
        role: 'VIEWER',
        expiresInHours: '24',
      }),
    ).toEqual({
      email: 'person@example.test',
      role: 'VIEWER',
      expiresInHours: 24,
    })
    expect(
      createInvitationRequestSchema.parse({ email: null }).email,
    ).toBeNull()
  })

  it('rejects invalid emails, roles, and expiry windows', () => {
    expect(
      createInvitationRequestSchema.safeParse({ email: 'not-an-email' })
        .success,
    ).toBe(false)
    expect(
      createInvitationRequestSchema.safeParse({ role: 'OWNER' }).success,
    ).toBe(false)
    expect(
      createInvitationRequestSchema.safeParse({ expiresInHours: 0 }).success,
    ).toBe(false)
    expect(
      createInvitationRequestSchema.safeParse({ expiresInHours: 721 }).success,
    ).toBe(false)
  })

  it('accepts only base64url invitation tokens of the expected length', () => {
    expect(invitationTokenSchema.parse(token)).toBe(token)
    expect(invitationTokenSchema.safeParse('short').success).toBe(false)
    expect(invitationTokenSchema.safeParse('A'.repeat(44)).success).toBe(false)
    expect(invitationTokenSchema.safeParse('A'.repeat(42) + '+').success).toBe(
      false,
    )
    expect(acceptInvitationRequestSchema.parse({ token })).toEqual({ token })
  })

  it('allows only editor and viewer member roles', () => {
    expect(updateMemberRoleRequestSchema.parse({ role: 'VIEWER' })).toEqual({
      role: 'VIEWER',
    })
    expect(
      updateMemberRoleRequestSchema.safeParse({ role: 'OWNER' }).success,
    ).toBe(false)
  })
})
