import type { Logger } from 'pino'
import {
  createNullEmailService,
  createPreviewEmailService,
  type EmailService,
} from './service.js'
import { createSesEmailService } from './ses.js'

export type EmailProvider = 'preview' | 'ses' | 'disabled'

export type EmailConfig = {
  provider: EmailProvider
  from: string
  previewDirectory: string
  region?: string | undefined
  accessKeyId?: string | undefined
  secretAccessKey?: string | undefined
  sessionToken?: string | undefined
}

export function createEmailService(
  config: EmailConfig,
  logger: Pick<Logger, 'info'>,
): EmailService {
  if (config.provider === 'disabled') return createNullEmailService()
  if (config.provider === 'ses') {
    if (!config.region || !config.accessKeyId || !config.secretAccessKey) {
      throw new Error(
        'SES email requires AWS_REGION, AWS_ACCESS_KEY_ID, and AWS_SECRET_ACCESS_KEY.',
      )
    }
    return createSesEmailService({
      region: config.region,
      from: config.from,
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
      sessionToken: config.sessionToken,
    })
  }
  return createPreviewEmailService({
    directory: config.previewDirectory,
    logger,
  })
}

export * from './service.js'
export * from './ses.js'
