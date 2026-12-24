import type { PrismaClient } from '../database/prisma.js'
import type { Logger } from 'pino'
import { REVOKED_INVITATION_RETENTION_MS } from '@wedraw/shared'

const batchSize = 100
const checkIntervalMs = 15 * 60 * 1000

export function purgeRevokedInvitations(
  db: PrismaClient,
  now = new Date(),
): Promise<number> {
  const cutoff = new Date(now.getTime() - REVOKED_INVITATION_RETENTION_MS)
  return db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM invitations
      WHERE revoked_at <= ${cutoff} AND redeemed_at IS NULL
      ORDER BY revoked_at, id
      LIMIT ${batchSize}
      FOR UPDATE SKIP LOCKED
    `
    if (rows.length === 0) return 0
    const result = await tx.invitation.deleteMany({
      where: { id: { in: rows.map(({ id }) => id) } },
    })
    return result.count
  })
}

export function startInvitationCleanup(db: PrismaClient, logger: Logger) {
  let stopped = false
  let pending: Promise<void> | undefined

  async function purge() {
    let total = 0
    while (!stopped) {
      const count = await purgeRevokedInvitations(db)
      total += count
      if (count < batchSize) break
    }
    if (total) logger.info({ count: total }, 'revoked invitations purged')
  }

  function run() {
    if (stopped || pending) return
    pending = purge()
      .catch((err: unknown) =>
        logger.error({ err }, 'invitation cleanup failed'),
      )
      .finally(() => {
        pending = undefined
      })
  }

  const timer = setInterval(run, checkIntervalMs)
  timer.unref()

  return async () => {
    stopped = true
    clearInterval(timer)
    await pending
  }
}
