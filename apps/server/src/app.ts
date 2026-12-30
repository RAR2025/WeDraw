import { randomUUID } from 'node:crypto'
import cors from 'cors'
import express from 'express'
import type { ErrorRequestHandler } from 'express'
import helmet from 'helmet'
import type { Logger } from 'pino'
import type {
  ApiError,
  HealthResponse,
  ReadinessResponse,
} from '@wedraw/shared'

import { createBoardAccessEvents } from './access-events.js'
import { HttpError } from './http-error.js'
import { authenticate, getCurrentUser } from './identity/authentication.js'
import { createBoardRouter } from './boards/routes.js'
import { createBoardViewRouter } from './boards/view.js'
import { createPublicBoardRouter } from './boards/public.js'
import { createNullEmailService } from './email/index.js'
import {
  createBoardSharingRouter,
  createInvitationRouter,
  type SharingOptions,
} from './sharing/routes.js'
import {
  createVersionReadRouter,
  createVersionRouter,
} from './versions/routes.js'
import { createCommentRouter } from './comments/routes.js'
import {
  createThumbnailReadRouter,
  createThumbnailWriteRouter,
} from './boards/thumbnails.js'
import type { CurrentUserResponse } from '@wedraw/shared'

function bodyParserError(error: unknown): HttpError | null {
  if (typeof error !== 'object' || error === null) return null
  const { type, status } = error as { type?: unknown; status?: unknown }
  if (type === 'entity.parse.failed') {
    return new HttpError(
      400,
      'INVALID_JSON',
      'The request body is not valid JSON.',
    )
  }
  if (type === 'entity.too.large') {
    return new HttpError(
      413,
      'PAYLOAD_TOO_LARGE',
      'The request body is too large.',
    )
  }
  if (typeof status === 'number' && status >= 400 && status < 500) {
    return new HttpError(
      status,
      'INVALID_REQUEST',
      'The request could not be processed.',
    )
  }
  return null
}

interface AppOptions {
  allowedOrigins: string[]
  isReady: () => boolean | Promise<boolean>
  logger: Logger
  identity?: Parameters<typeof authenticate>[0]
  sharing?: SharingOptions
}

export function createApp({
  allowedOrigins,
  isReady,
  logger,
  identity,
  sharing,
}: AppOptions) {
  const app = express()
  app.disable('x-powered-by')
  app.use((req, res, next) => {
    const requestId = randomUUID()
    const start = performance.now()
    res.locals.requestId = requestId
    res.setHeader('X-Request-Id', requestId)
    res.on('finish', () => {
      logger.info(
        {
          requestId,
          method: req.method,
          statusCode: res.statusCode,
          durationMs: Math.round(performance.now() - start),
        },
        'request completed',
      )
    })
    next()
  })
  app.use(helmet())
  app.use(cors({ origin: allowedOrigins }))
  app.use(express.json({ limit: '64kb' }))

  app.get('/api/health', (_req, res) => {
    const body: HealthResponse = {
      data: { service: 'wedraw-server', status: 'ok' },
      requestId: res.locals.requestId,
    }
    res.set('Cache-Control', 'no-store').json(body)
  })

  app.get('/api/ready', async (_req, res, next) => {
    res.set('Cache-Control', 'no-store')
    if (!(await isReady())) {
      return next(
        new HttpError(503, 'SERVICE_UNAVAILABLE', 'Server is not ready'),
      )
    }
    const body: ReadinessResponse = {
      data: { status: 'ready' },
      requestId: res.locals.requestId,
    }
    res.json(body)
  })

  if (identity) {
    // Anonymous-capable reads must be mounted before the auth middleware.
    app.use('/api/v1/public', createPublicBoardRouter(identity))
    app.use('/api/v1/boards', createBoardViewRouter(identity))
    app.use('/api/v1/boards', createCommentRouter(identity))
    app.use('/api/v1/boards', createThumbnailReadRouter(identity))
    app.use('/api/v1/boards', createVersionReadRouter(identity))
  }

  app.use('/api/v1', authenticate(identity))

  app.get('/api/v1/users/me', (_req, res) => {
    const body: CurrentUserResponse = {
      data: getCurrentUser(res),
      requestId: res.locals.requestId,
    }
    res.set('Cache-Control', 'no-store').json(body)
  })

  if (identity) {
    const sharingOptions: SharingOptions = sharing ?? {
      email: createNullEmailService(),
      accessEvents: createBoardAccessEvents(),
      invitationBaseUrl: 'http://localhost:5173',
      invitationTtlHours: 168,
    }
    app.use('/api/v1/boards', createBoardRouter(identity))
    app.use(
      '/api/v1/boards',
      createBoardSharingRouter(identity, sharingOptions),
    )
    app.use('/api/v1/boards', createThumbnailWriteRouter(identity))
    app.use(
      '/api/v1/boards',
      createVersionRouter(identity, sharingOptions.accessEvents),
    )
    app.use('/api/v1/invitations', createInvitationRouter(identity))
  }

  app.use((_req, _res, next) =>
    next(new HttpError(404, 'NOT_FOUND', 'Route not found')),
  )

  const handleError: ErrorRequestHandler = (
    error: unknown,
    _req,
    res,
    next,
  ) => {
    if (res.headersSent) return next(error)
    const requestId = res.locals.requestId
    const known = error instanceof HttpError ? error : bodyParserError(error)
    if (!known) {
      logger.error({ err: error, requestId }, 'request failed')
    }
    const body: ApiError = {
      error: {
        code: known ? known.code : 'INTERNAL_ERROR',
        message: known ? known.message : 'An unexpected error occurred',
      },
      requestId,
    }
    res.status(known ? known.status : 500).json(body)
  }
  app.use(handleError)
  return app
}
