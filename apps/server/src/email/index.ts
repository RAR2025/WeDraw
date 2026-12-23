import {
  createNullEmailService,
  type EmailService,
} from './service.js'
import { createSmtpEmailService } from './smtp.js'

export type EmailProvider = 'smtp' | 'disabled'

export type EmailConfig = {
  provider: EmailProvider
  from: string
  smtpHost?: string | undefined
  smtpPort?: number | undefined
  smtpSecure?: boolean | undefined
  smtpUser?: string | undefined
  smtpPassword?: string | undefined
}

export function createEmailService(config: EmailConfig): EmailService {
  if (config.provider === 'disabled') return createNullEmailService()
  if (!config.smtpHost) {
    throw new Error('SMTP email requires SMTP_HOST.')
  }
  return createSmtpEmailService({
    host: config.smtpHost,
    port: config.smtpPort ?? 587,
    secure: config.smtpSecure,
    user: config.smtpUser,
    pass: config.smtpPassword,
    from: config.from,
  })
}

export * from './service.js'
export * from './smtp.js'
