import { createServer } from 'node:http'
import pino from 'pino'
import { createPrismaClient } from './database/prisma.js'
import { createBoardAccessEvents } from './access-events.js'
import { createEmailService } from './email/index.js'
import { createFirebaseVerifier } from './identity/firebase.js'
import { createApp } from './app.js'
import { startTrashCleanup } from './boards/trash.js'
import { loadEnv } from './env.js'
import { attachCollaboration } from './collaboration/server.js'
import { startSnapshotWorker } from './collaboration/persistence.js'
import { startInvitationCleanup } from './sharing/cleanup.js'
import { startVersionWorker } from './versions/service.js'

function start() {
  const env = loadEnv(process.env)
  const logger = pino({ level: env.LOG_LEVEL })
  const db = env.DATABASE_URL
    ? createPrismaClient(env.DATABASE_URL)
    : undefined
  const identity =
    db && env.FIREBASE_PROJECT_ID
      ? { db, verifyToken: createFirebaseVerifier(env.FIREBASE_PROJECT_ID) }
      : undefined
  const accessEvents = createBoardAccessEvents()
  const email = createEmailService({
    provider: env.NODE_ENV === 'test' ? 'disabled' : env.EMAIL_PROVIDER,
    from: env.EMAIL_FROM,
    smtpHost: env.SMTP_HOST,
    smtpPort: env.SMTP_PORT,
    smtpSecure: env.SMTP_SECURE,
    smtpUser: env.SMTP_USER,
    smtpPassword: env.SMTP_PASSWORD,
  })
  let ready = false
  let shuttingDown = false
  let stopTrashCleanup: (() => Promise<void>) | undefined
  let stopInvitationCleanup: (() => Promise<void>) | undefined
  let stopVersionWorker: (() => Promise<void>) | undefined
  const server = createServer(
    createApp({
      allowedOrigins: env.CORS_ORIGINS,
      isReady: async () => {
        if (!ready || !db) return ready
        try {
          await db.$queryRaw`SELECT 1`
          return ready
        } catch {
          return false
        }
      },
      identity,
      sharing: {
        email,
        accessEvents,
        invitationBaseUrl: env.APP_WEB_URL,
        invitationTtlHours: env.INVITATION_TTL_HOURS,
      },
      logger,
    }),
  )

  const limits = {
    count: env.SNAPSHOT_UPDATE_COUNT,
    bytes: env.SNAPSHOT_DOCUMENT_BYTES,
    ageMs: env.SNAPSHOT_MAX_AGE_MS,
  }
  const stopSnapshots =
    identity && startSnapshotWorker(identity.db, limits, logger)
  const stopCollaboration =
    identity &&
    attachCollaboration(
      server,
      identity,
      env.CORS_ORIGINS,
      limits,
      accessEvents,
    )

  function shutdown(signal: NodeJS.Signals) {
    if (shuttingDown) return
    shuttingDown = true
    ready = false
    logger.info({ signal }, 'draining HTTP server')
    const deadline = setTimeout(() => {
      logger.error('shutdown deadline exceeded')
      process.exitCode = 1
      server.closeAllConnections()
    }, env.SHUTDOWN_TIMEOUT_MS)
    deadline.unref()
    const draining = Promise.all([
      stopCollaboration?.(),
      stopSnapshots?.(),
      stopTrashCleanup?.(),
      stopInvitationCleanup?.(),
      stopVersionWorker?.(),
    ])
    server.close((error) => {
      void (async () => {
        await draining
        await db?.$disconnect()
      })()
        .catch(() => {
          process.exitCode = 1
          logger.error('database shutdown failed')
        })
        .finally(() => clearTimeout(deadline))
      if (error) {
        process.exitCode = 1
        logger.error({ err: error }, 'HTTP server close failed')
      }
    })
    server.closeIdleConnections()
  }

  server.once('error', (error) => {
    logger.fatal({ err: error }, 'HTTP server failed')
    process.exitCode = 1
  })
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
  server.listen(env.PORT, env.HOST, () => {
    ready = !shuttingDown
    if (ready && db && env.NODE_ENV !== 'test') {
      stopTrashCleanup = startTrashCleanup(db, logger)
      stopInvitationCleanup = startInvitationCleanup(db, logger)
      stopVersionWorker = startVersionWorker(
        db,
        {
          intervalMs: env.VERSION_AUTO_INTERVAL_MS,
          minUpdates: env.VERSION_AUTO_UPDATE_THRESHOLD,
        },
        logger,
      )
    }
    logger.info({ host: env.HOST, port: env.PORT }, 'HTTP server listening')
  })
}

try {
  start()
} catch (error) {
  pino().fatal({ err: error }, 'startup failed')
  process.exitCode = 1
}
