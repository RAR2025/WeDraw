import { createHash, createHmac } from 'node:crypto'
import type { EmailMessage, EmailService } from './service.js'

export type AwsSigningInput = {
  method: string
  url: URL
  headers: Record<string, string>
  payload: string
  region: string
  service: string
  accessKeyId: string
  secretAccessKey: string
  sessionToken?: string | undefined
  now?: Date
}

function sha256Hex(value: string) {
  return createHash('sha256').update(value, 'utf8').digest('hex')
}

function hmac(key: string | Buffer, value: string) {
  return createHmac('sha256', key).update(value, 'utf8').digest()
}

export function signAwsRequest(input: AwsSigningInput) {
  const now = input.now ?? new Date()
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '')
  const dateStamp = amzDate.slice(0, 8)
  const payloadHash = sha256Hex(input.payload)
  const headers = new Map<string, string>([
    ['content-type', 'application/json'],
    ['host', input.url.host],
    ['x-amz-content-sha256', payloadHash],
    ['x-amz-date', amzDate],
  ])
  if (input.sessionToken)
    headers.set('x-amz-security-token', input.sessionToken)
  for (const [name, value] of Object.entries(input.headers))
    headers.set(name.toLowerCase(), value.trim())

  const sorted = [...headers.entries()].sort(([a], [b]) =>
    a < b ? -1 : a > b ? 1 : 0,
  )
  const canonicalHeaders = sorted
    .map(([name, value]) => `${name}:${value}\n`)
    .join('')
  const signedHeaders = sorted.map(([name]) => name).join(';')
  const canonicalRequest = [
    input.method,
    input.url.pathname,
    input.url.searchParams.toString(),
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n')
  const scope = `${dateStamp}/${input.region}/${input.service}/aws4_request`
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    scope,
    sha256Hex(canonicalRequest),
  ].join('\n')
  let signingKey = hmac('AWS4' + input.secretAccessKey, dateStamp)
  signingKey = hmac(signingKey, input.region)
  signingKey = hmac(signingKey, input.service)
  signingKey = hmac(signingKey, 'aws4_request')
  const signature = createHmac('sha256', signingKey)
    .update(stringToSign, 'utf8')
    .digest('hex')
  return {
    headers: Object.fromEntries(sorted),
    authorization:
      `AWS4-HMAC-SHA256 Credential=${input.accessKeyId}/${scope}, ` +
      `SignedHeaders=${signedHeaders}, Signature=${signature}`,
  }
}

export type SesOptions = {
  region: string
  from: string
  accessKeyId: string
  secretAccessKey: string
  sessionToken?: string | undefined
  fetch?: typeof fetch
}

export function createSesEmailService(options: SesOptions): EmailService {
  const sendRequest = options.fetch ?? fetch
  return {
    async send(message: EmailMessage) {
      const url = new URL(
        `https://email.${options.region}.amazonaws.com/v2/email/outbound-emails`,
      )
      const payload = JSON.stringify({
        FromEmailAddress: options.from,
        Destination: { ToAddresses: [message.to] },
        Content: {
          Simple: {
            Subject: { Data: message.subject, Charset: 'UTF-8' },
            Body: {
              Text: { Data: message.text, Charset: 'UTF-8' },
              Html: { Data: message.html, Charset: 'UTF-8' },
            },
          },
        },
      })
      const { headers, authorization } = signAwsRequest({
        method: 'POST',
        url,
        headers: {},
        payload,
        region: options.region,
        service: 'ses',
        accessKeyId: options.accessKeyId,
        secretAccessKey: options.secretAccessKey,
        sessionToken: options.sessionToken,
      })
      const response = await sendRequest(url, {
        method: 'POST',
        headers: { ...headers, authorization },
        body: payload,
        signal: AbortSignal.timeout(10_000),
      })
      if (!response.ok)
        throw new Error(`SES rejected the email (${response.status}).`)
    },
  }
}
