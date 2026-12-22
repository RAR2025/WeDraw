import { createHash, randomBytes } from 'node:crypto'

export function hashInvitationToken(token: string): Uint8Array<ArrayBuffer> {
  const digest = createHash('sha256').update(token, 'utf8').digest()
  const bytes = new Uint8Array(digest.length)
  bytes.set(digest)
  return bytes
}

export function createInvitationToken() {
  const token = randomBytes(32).toString('base64url')
  return { token, digest: hashInvitationToken(token) }
}
