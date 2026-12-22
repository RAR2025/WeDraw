import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { createInvitationToken, hashInvitationToken } from './tokens.js'

describe('invitation tokens', () => {
  it('creates unpredictable base64url credentials and stores only a digest', () => {
    const first = createInvitationToken()
    const second = createInvitationToken()
    expect(first.token).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(first.token).not.toBe(second.token)
    expect(first.digest).toHaveLength(32)
    expect(Buffer.from(first.digest).toString('hex')).toBe(
      createHash('sha256').update(first.token).digest('hex'),
    )
    expect(Buffer.from(first.digest).toString('utf8')).not.toContain(
      first.token,
    )
  })

  it('hashes deterministically', () => {
    expect(hashInvitationToken('same-token')).toEqual(
      hashInvitationToken('same-token'),
    )
    expect(hashInvitationToken('same-token')).not.toEqual(
      hashInvitationToken('other-token'),
    )
  })
})
