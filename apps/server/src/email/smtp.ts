import nodemailer from 'nodemailer'
import type { EmailMessage, EmailService } from './service.js'

export type SmtpMailOptions = {
  from: string
  to: string
  subject: string
  text: string
  html: string
}

export type SmtpTransport = {
  sendMail(mail: SmtpMailOptions): Promise<unknown>
}

export type SmtpOptions = {
  host: string
  port: number
  secure?: boolean | undefined
  user?: string | undefined
  pass?: string | undefined
  from: string
  transport?: SmtpTransport | undefined
}

export function createSmtpEmailService(options: SmtpOptions): EmailService {
  const transport: SmtpTransport =
    options.transport ??
    nodemailer.createTransport({
      host: options.host,
      port: options.port,
      secure: options.secure ?? options.port === 465,
      auth: options.user
        ? { user: options.user, pass: options.pass ?? '' }
        : undefined,
    })
  return {
    async send(message: EmailMessage) {
      await transport.sendMail({
        from: options.from,
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
      })
    },
  }
}
