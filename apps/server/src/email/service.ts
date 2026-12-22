import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Logger } from 'pino'

export type EmailMessage = {
  to: string
  subject: string
  text: string
  html: string
}

export interface EmailService {
  send(message: EmailMessage): Promise<void>
}

export function createNullEmailService(): EmailService {
  return { send: async () => undefined }
}

export type RecordingEmailService = EmailService & {
  messages: EmailMessage[]
}

export function createRecordingEmailService(): RecordingEmailService {
  const messages: EmailMessage[] = []
  return {
    messages,
    send: async (message) => {
      messages.push(message)
    },
  }
}

export function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function previewDocument(message: EmailMessage) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(message.subject)}</title>
</head>
<body style="margin:0;padding:24px;background:#f4f5f7;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#111827">
<main style="max-width:640px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden">
<header style="padding:16px 24px;background:#eef2ff;border-bottom:1px solid #e5e7eb;font-size:13px">
<p style="margin:0 0 4px"><strong>To:</strong> ${escapeHtml(message.to)}</p>
<p style="margin:0"><strong>Subject:</strong> ${escapeHtml(message.subject)}</p>
</header>
<section style="padding:24px">${message.html}</section>
<footer style="padding:16px 24px;border-top:1px solid #e5e7eb;background:#f9fafb">
<p style="margin:0 0 8px;font-size:12px;color:#6b7280">Plain text</p>
<pre style="margin:0;white-space:pre-wrap;font-size:13px">${escapeHtml(message.text)}</pre>
</footer>
</main>
</body>
</html>
`
}

export function createPreviewEmailService(options: {
  directory: string
  logger: Pick<Logger, 'info'>
}): EmailService {
  return {
    async send(message) {
      await mkdir(options.directory, { recursive: true })
      const file = join(
        options.directory,
        `${Date.now()}-${randomUUID().slice(0, 8)}.html`,
      )
      await writeFile(file, previewDocument(message), 'utf8')
      options.logger.info({ to: message.to, file }, 'email preview written')
    },
  }
}
