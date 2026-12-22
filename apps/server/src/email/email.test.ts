import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import pino from 'pino'
import { afterEach, describe, expect, it } from 'vitest'
import {
  createEmailService,
  createNullEmailService,
  createPreviewEmailService,
  createRecordingEmailService,
} from './index.js'
import { createSesEmailService, signAwsRequest } from './ses.js'

const logger = pino({ level: 'silent' })
const message = {
  to: 'person@example.test',
  subject: 'Board invite <script>',
  text: 'Open https://example.test/invite',
  html: '<p>Hello &amp; welcome</p>',
}
const directories: string[] = []

async function temporaryDirectory() {
  const directory = await mkdtemp(join(tmpdir(), 'collabdraw-email-'))
  directories.push(directory)
  return directory
}

afterEach(async () => {
  await Promise.all(
    directories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  )
})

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

  it('writes an HTML preview to the configured directory', async () => {
    const directory = await temporaryDirectory()
    const emails = createPreviewEmailService({ directory, logger })
    await emails.send(message)
    const files = await readdir(directory)
    expect(files).toHaveLength(1)
    expect(files[0]).toMatch(/\.html$/)
    const preview = await readFile(join(directory, files[0]!), 'utf8')
    expect(preview).toContain('person@example.test')
    expect(preview).toContain('Board invite &lt;script&gt;')
    expect(preview).toContain('Open https://example.test/invite')
    expect(preview).toContain('<p>Hello &amp; welcome</p>')
  })

  it('selects adapters from configuration', async () => {
    const directory = await temporaryDirectory()
    expect(
      createEmailService(
        {
          provider: 'disabled',
          from: 'from@example.test',
          previewDirectory: directory,
        },
        logger,
      ),
    ).toBeDefined()
    const preview = createEmailService(
      {
        provider: 'preview',
        from: 'from@example.test',
        previewDirectory: directory,
      },
      logger,
    )
    await preview.send(message)
    expect(await readdir(directory)).toHaveLength(1)
    expect(() =>
      createEmailService(
        {
          provider: 'ses',
          from: 'from@example.test',
          previewDirectory: directory,
        },
        logger,
      ),
    ).toThrow(/AWS_REGION/)
  })

  it('signs an AWS SES v2 request and posts it through the injected transport', async () => {
    const calls: { url: URL; init: RequestInit }[] = []
    const emails = createSesEmailService({
      region: 'us-east-1',
      from: 'CollabDraw <no-reply@example.test>',
      accessKeyId: 'AKIAEXAMPLE',
      secretAccessKey: 'secret',
      fetch: async (url, init) => {
        calls.push({ url: url as URL, init: init ?? {} })
        return new Response('{}', { status: 200 })
      },
    })
    await emails.send(message)
    expect(calls).toHaveLength(1)
    const call = calls[0]!
    expect(call.url.toString()).toBe(
      'https://email.us-east-1.amazonaws.com/v2/email/outbound-emails',
    )
    const headers = call.init.headers as Record<string, string>
    expect(headers.authorization).toMatch(
      /^AWS4-HMAC-SHA256 Credential=AKIAEXAMPLE\/\d{8}\/us-east-1\/ses\/aws4_request, SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/,
    )
    expect(headers['x-amz-date']).toMatch(/^\d{8}T\d{6}Z$/)
    const payload = JSON.parse(String(call.init.body)) as {
      Destination: { ToAddresses: string[] }
      Content: { Simple: { Subject: { Data: string } } }
    }
    expect(payload.Destination.ToAddresses).toEqual([message.to])
    expect(payload.Content.Simple.Subject.Data).toBe(message.subject)
  })

  it('reports SES failures without retrying with real credentials', async () => {
    const emails = createSesEmailService({
      region: 'eu-west-1',
      from: 'from@example.test',
      accessKeyId: 'AKIAEXAMPLE',
      secretAccessKey: 'secret',
      fetch: async () => new Response('', { status: 429 }),
    })
    await expect(emails.send(message)).rejects.toThrow(/429/)
  })

  it('produces a stable signature for fixed inputs', () => {
    const input = {
      method: 'POST',
      url: new URL(
        'https://email.us-east-1.amazonaws.com/v2/email/outbound-emails',
      ),
      headers: {},
      payload: '{"hello":"world"}',
      region: 'us-east-1',
      service: 'ses',
      accessKeyId: 'AKIAEXAMPLE',
      secretAccessKey: 'secret',
      now: new Date('2026-12-22T10:00:00.000Z'),
    }
    const first = signAwsRequest(input)
    expect(signAwsRequest(input)).toEqual(first)
    expect(first.headers['x-amz-date']).toBe('20261222T100000Z')
    expect(first.authorization).toContain(
      '/20261222/us-east-1/ses/aws4_request',
    )
  })
})
