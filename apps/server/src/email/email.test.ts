import { describe, expect, it } from 'vitest'
import {
  createEmailService,
  createNullEmailService,
  createRecordingEmailService,
  createSmtpEmailService,
  type SmtpMailOptions,
} from './index.js'

const message = {
  to: 'person@example.test',
  subject: 'Board invite <script>',
  text: 'Open https://example.test/invite',
  html: '<p>Hello &amp; welcome</p>',
}

describe('email service abstraction', () => {
  it('does nothing through the null adapter', async () => {
    await expect(
      createNullEmailService().send(message),
    ).resolves.toBeUndefined()
  })

  it('records messages for tests without sending anything', async () => {
    const emails = createRecordingEmailService()
    await emails.send(message)
    expect(emails.messages).toEqual([message])
  })

  it('selects adapters from configuration', () => {
    expect(
      createEmailService({ provider: 'disabled', from: 'from@example.test' }),
    ).toBeDefined()
    expect(() =>
      createEmailService({ provider: 'smtp', from: 'from@example.test' }),
    ).toThrow(/SMTP_HOST/)
    expect(
      createEmailService({
        provider: 'smtp',
        from: 'from@example.test',
        smtpHost: 'smtp.example.test',
      }),
    ).toBeDefined()
  })

  it('sends through the SMTP adapter via the injected transport', async () => {
    const sent: SmtpMailOptions[] = []
    const emails = createSmtpEmailService({
      host: 'smtp.example.test',
      port: 587,
      from: 'WeDraw <no-reply@example.test>',
      transport: {
        sendMail: async (mail) => {
          sent.push(mail)
        },
      },
    })
    await emails.send(message)
    expect(sent).toEqual([
      {
        from: 'WeDraw <no-reply@example.test>',
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
      },
    ])
  })

  it('reports SMTP transport failures', async () => {
    const emails = createSmtpEmailService({
      host: 'smtp.example.test',
      port: 465,
      secure: true,
      user: 'user',
      pass: 'secret',
      from: 'from@example.test',
      transport: {
        sendMail: async () => {
          throw new Error('SMTP rejected the email (535).')
        },
      },
    })
    await expect(emails.send(message)).rejects.toThrow(/535/)
  })
})
