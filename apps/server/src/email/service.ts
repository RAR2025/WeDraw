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
