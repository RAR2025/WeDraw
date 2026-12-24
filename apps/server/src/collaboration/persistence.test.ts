import { describe, expect, it } from 'vitest'
import { transientDatabaseError } from './persistence.js'

describe('transientDatabaseError', () => {
  it('recognizes Prisma and PostgreSQL transient codes', () => {
    expect(transientDatabaseError({ code: 'P1001' })).toBe(true)
    expect(transientDatabaseError({ errorCode: '57P01' })).toBe(true)
    expect(transientDatabaseError({ code: 'ECONNRESET' })).toBe(true)
  })

  it('recognizes driver adapter connection loss and nested causes', () => {
    expect(
      transientDatabaseError(new Error('Connection terminated unexpectedly')),
    ).toBe(true)
    expect(
      transientDatabaseError({
        cause: { code: 'ECONNREFUSED' },
      }),
    ).toBe(true)
  })

  it('rejects permanent and unknown errors', () => {
    expect(transientDatabaseError({ code: 'P2002' })).toBe(false)
    expect(transientDatabaseError(new Error('Invalid update'))).toBe(false)
    expect(transientDatabaseError(null)).toBe(false)
  })
})
