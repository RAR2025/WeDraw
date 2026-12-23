import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { IncomingMessage, Server } from 'node:http'
import type { Duplex } from 'node:stream'
import {
  AWARENESS,
  DURABLE_UPDATE,
  COLLABORATION_PROTOCOL_VERSION,
  COLLAB_HEARTBEAT_MS,
  COLLAB_SOCKET_PATH,
  MAX_COLLAB_FRAME,
  SYNC,
  collaborationAuthSchema,
  collaborationCursorSchema,
  type BoardRole,
  type Collaborator,
} from '@wedraw/shared'
import * as decoding from 'lib0/decoding'
import * as encoding from 'lib0/encoding'
import * as awarenessProtocol from 'y-protocols/awareness'
import * as syncProtocol from 'y-protocols/sync'
import WebSocket, { WebSocketServer } from 'ws'
import * as Y from 'yjs'
import type { BoardAccessEvents } from '../access-events.js'
import { findBoardAccess, findBoardRole } from '../boards/authorization.js'
import { HttpError } from '../http-error.js'
import {
  loadBoardDocument,
  persistBoardUpdate,
  transientDatabaseError,
  type SnapshotLimits,
} from './persistence.js'
import {
  resolveIdentity,
  type IdentityOptions,
} from '../identity/authentication.js'

const ROOM_IDLE_MS = 5 * 60_000
const MAX_AWARENESS_BYTES = 1024
const MAX_PENDING_BYTES = 4 * MAX_COLLAB_FRAME
const COLORS = [
  '#4338ca',
  '#0369a1',
  '#047857',
  '#a21caf',
  '#b45309',
  '#be123c',
]

type Membership = {
  room: Room
  role: BoardRole
  user: Omit<Collaborator, 'cursor'>
  clientId: number
  expiresAt: number
  // Viewers admitted through link or public access rather than membership.
  linked: boolean
}

type Room = {
  generation: number
  doc: Y.Doc
  awareness: awarenessProtocol.Awareness
  peers: Map<WebSocket, number>
  pending: Promise<void>
  idle?: ReturnType<typeof setTimeout>
  stale?: boolean
}

function send(socket: WebSocket, data: Uint8Array | string) {
  if (socket.readyState !== WebSocket.OPEN) return
  if (socket.bufferedAmount > MAX_PENDING_BYTES) socket.terminate()
  else socket.send(data)
}

function frame(type: number, write: (encoder: encoding.Encoder) => void) {
  const encoder = encoding.createEncoder()
  encoding.writeVarUint(encoder, type)
  write(encoder)
  return encoding.toUint8Array(encoder)
}

function createRoom(generation: number, state: Uint8Array): Room {
  const doc = new Y.Doc()
  Y.applyUpdate(doc, state)
  const awareness = new awarenessProtocol.Awareness(doc)
  awareness.setLocalState(null)
  const room: Room = {
    generation,
    doc,
    awareness,
    peers: new Map(),
    pending: Promise.resolve(),
  }
  doc.on('update', (update: Uint8Array) => {
    const data = frame(SYNC, (encoder) =>
      syncProtocol.writeUpdate(encoder, update),
    )
    for (const peer of room.peers.keys()) send(peer, data)
  })
  awareness.on(
    'update',
    ({
      added,
      updated,
      removed,
    }: {
      added: number[]
      updated: number[]
      removed: number[]
    }) => {
      const data = frame(AWARENESS, (encoder) =>
        encoding.writeVarUint8Array(
          encoder,
          awarenessProtocol.encodeAwarenessUpdate(awareness, [
            ...added,
            ...updated,
            ...removed,
          ]),
        ),
      )
      for (const peer of room.peers.keys()) send(peer, data)
    },
  )
  return room
}

function updateAwareness(bytes: Uint8Array, session: Membership) {
  if (bytes.length > MAX_AWARENESS_BYTES) throw new Error('Awareness too large')
  const decoder = decoding.createDecoder(bytes)
  if (
    decoding.readVarUint(decoder) !== 1 ||
    decoding.readVarUint(decoder) !== session.clientId
  )
    throw new Error('Invalid awareness identity')
  const clock = decoding.readVarUint(decoder)
  if (clock > 0xffffffff) throw new Error('Invalid awareness clock')
  const state: unknown = JSON.parse(decoding.readVarString(decoder))
  if (
    decoding.hasContent(decoder) ||
    !state ||
    typeof state !== 'object' ||
    !('cursor' in state)
  )
    throw new Error('Invalid awareness state')
  const cursor = collaborationCursorSchema.nullable().parse(state.cursor)
  const { room, clientId, user } = session
  // Preserve the awareness wire format and clock. Identity is server-derived.
  const sanitized = frame(1, (encoder) => {
    encoding.writeVarUint(encoder, clientId)
    encoding.writeVarUint(encoder, clock)
    encoding.writeVarString(encoder, JSON.stringify({ ...user, cursor }))
  })
  awarenessProtocol.applyAwarenessUpdate(room.awareness, sanitized, session)
}

export function attachCollaboration(
  server: Server,
  identity: IdentityOptions,
  origins: string[],
  limits: SnapshotLimits,
  accessEvents?: BoardAccessEvents,
) {
  const rooms = new Map<string, Room>()
  const sessions = new Map<WebSocket, Membership>()
  const messages = new Set<Promise<void>>()
  const updateIdSchema = z.uuid()
  let stopping = false
  const unsubscribe = accessEvents?.subscribe((event) => {
    const room = rooms.get(event.boardId)
    if (!room) return
    if (event.type === 'document-changed') {
      room.stale = true
      for (const socket of room.peers.keys())
        socket.close(4004, 'Board document changed')
      return
    }
    for (const socket of room.peers.keys()) {
      const membership = sessions.get(socket)
      if (membership?.room !== room) continue
      if (membership.linked) {
        if (event.access === 'PRIVATE')
          socket.close(4003, 'Board access changed')
        continue
      }
      if (event.userId && membership.user.userId !== event.userId) continue
      if (event.userId === undefined) continue
      socket.close(4003, 'Board access changed')
    }
  })
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_COLLAB_FRAME,
    perMessageDeflate: false,
  })
  const upgrade = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    if (
      stopping ||
      req.url !== COLLAB_SOCKET_PATH ||
      !req.headers.origin ||
      !origins.includes(req.headers.origin) ||
      wss.clients.size >= 256
    ) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
      return
    }
    wss.handleUpgrade(req, socket, head, (peer) => wss.emit('connection', peer))
  }
  server.on('upgrade', upgrade)

  function disposeRoom(boardId: string, room: Room) {
    clearTimeout(room.idle)
    rooms.delete(boardId)
    room.doc.destroy()
  }

  wss.on('connection', (socket) => {
    let session: Membership | undefined
    let boardId: string
    let alive = true
    let messageCount = 0
    let pendingBytes = 0
    let queue = Promise.resolve()
    const deadline = setTimeout(() => socket.terminate(), 5000)

    async function authorized() {
      if (!session || socket.readyState !== WebSocket.OPEN) return false
      if (Date.now() >= session.expiresAt) {
        socket.close(4001, 'Session expired')
        return false
      }
      if (session.linked) {
        const access = await findBoardAccess(identity.db, boardId)
        if (!access || access === 'PRIVATE') {
          socket.close(4003, 'Board access changed')
          return false
        }
        return socket.readyState === WebSocket.OPEN
      }
      const role = await findBoardRole(
        identity.db,
        boardId,
        session.user.userId,
      )
      if (!role || role !== session.role) {
        socket.close(4003, 'Board access changed')
        return false
      }
      return socket.readyState === WebSocket.OPEN
    }

    const heartbeat = setInterval(() => {
      if (!alive) return socket.terminate()
      alive = false
      messageCount = 0
      socket.ping()
      void authorized()
        .then((allowed) => {
          if (allowed) send(socket, JSON.stringify({ type: 'heartbeat' }))
        })
        .catch(() => socket.close(1011))
    }, COLLAB_HEARTBEAT_MS)

    socket.on('pong', () => {
      alive = true
    })
    socket.on('error', () => socket.terminate())
    socket.on('close', () => {
      clearTimeout(deadline)
      clearInterval(heartbeat)
      if (!session) return
      sessions.delete(socket)
      const { room, clientId } = session
      room.peers.delete(socket)
      awarenessProtocol.removeAwarenessStates(
        room.awareness,
        [clientId],
        socket,
      )
      room.awareness.meta.delete(clientId)
      if (room.stale) {
        if (room.peers.size === 0) {
          if (rooms.get(boardId) === room) rooms.delete(boardId)
          clearTimeout(room.idle)
          room.doc.destroy()
        }
        return
      }
      if (!stopping && room.peers.size === 0 && rooms.get(boardId) === room) {
        room.idle = setTimeout(() => {
          void room.pending.then(() => {
            if (room.peers.size === 0 && rooms.get(boardId) === room)
              disposeRoom(boardId, room)
          })
        }, ROOM_IDLE_MS)
      }
    })

    async function receive(data: Buffer, binary: boolean) {
      if (!session) {
        if (binary || data.length > 9000)
          throw new Error('Invalid authentication frame')
        const auth = collaborationAuthSchema.parse(JSON.parse(data.toString()))
        const resolved = auth.token
          ? await resolveIdentity(identity, auth.token)
          : undefined
        if (socket.readyState !== WebSocket.OPEN) return
        if (resolved && Date.now() >= resolved.expiresAt)
          return socket.close(4001, 'Session expired')
        boardId = auth.boardId
        let role = resolved
          ? await findBoardRole(identity.db, boardId, resolved.user.id)
          : null
        const linked = !role
        if (linked) {
          const access = await findBoardAccess(identity.db, boardId)
          if (!access || access === 'PRIVATE')
            return socket.close(4003, 'Board access denied')
          role = 'VIEWER'
        }
        let room = rooms.get(boardId)
        if (room?.stale) room = undefined
        if (!room) {
          if (rooms.size >= 64) return socket.close(1013, 'Collaboration busy')
          const loaded = await loadBoardDocument(
            identity.db,
            boardId,
            resolved?.user.id,
          )
          if (socket.readyState !== WebSocket.OPEN || stopping) return
          role = loaded.role
          if (
            auth.generation !== undefined &&
            loaded.generation !== auth.generation
          )
            return socket.close(4004, 'Board generation changed')
          room = rooms.get(boardId)
          if (!room) {
            if (rooms.size >= 64)
              return socket.close(1013, 'Collaboration busy')
            room = createRoom(loaded.generation, loaded.state)
            rooms.set(boardId, room)
          }
        }
        if (
          auth.generation !== undefined &&
          room.generation !== auth.generation
        )
          return socket.close(4004, 'Board generation changed')
        if (
          room.peers.size >= 32 ||
          [...room.peers.values()].includes(auth.clientId) ||
          auth.clientId === room.awareness.clientID
        )
          return socket.close(1013, 'Collaboration busy')
        if (!role) return socket.close(4003, 'Board access denied')
        clearTimeout(deadline)
        clearTimeout(room.idle)
        const actor = resolved?.user
        const userId = actor?.id ?? randomUUID()
        const name = (
          actor?.displayName ||
          actor?.email?.split('@')[0] ||
          (actor ? 'Collaborator' : 'Guest')
        ).slice(0, 160)
        const color = COLORS[parseInt(userId.slice(0, 8), 16) % COLORS.length]!
        session = {
          room,
          clientId: auth.clientId,
          role,
          expiresAt: resolved?.expiresAt ?? Number.POSITIVE_INFINITY,
          linked,
          user: { userId, name, color },
        }
        sessions.set(socket, session)
        room.peers.set(socket, auth.clientId)
        send(
          socket,
          JSON.stringify({
            type: 'ready',
            generation: room.generation,
            role,
            user: session.user,
          }),
        )
        send(
          socket,
          frame(AWARENESS, (encoder) =>
            encoding.writeVarUint8Array(
              encoder,
              awarenessProtocol.encodeAwarenessUpdate(room.awareness, [
                ...room.awareness.getStates().keys(),
              ]),
            ),
          ),
        )
        return
      }
      if (!binary) throw new Error('Expected binary message')
      const decoder = decoding.createDecoder(data)
      const type = decoding.readVarUint(decoder)
      const { room } = session
      if (type === AWARENESS) {
        const bytes = decoding.readVarUint8Array(decoder)
        if (decoding.hasContent(decoder))
          throw new Error('Trailing awareness bytes')
        updateAwareness(bytes, session)
        return
      }
      if (type === DURABLE_UPDATE) {
        const generation = decoding.readVarUint(decoder)
        const updateId = updateIdSchema.parse(decoding.readVarString(decoder))
        const bytes = decoding.readVarUint8Array(decoder)
        if (decoding.hasContent(decoder))
          throw new Error('Trailing update bytes')
        if (session.role === 'VIEWER')
          return socket.close(4003, 'Board is read only')
        if (generation !== room.generation)
          return socket.close(4004, 'Board generation changed')
        const { user, expiresAt } = session
        const write = room.pending.then(async () => {
          if (Date.now() >= expiresAt)
            return socket.close(4001, 'Session expired')
          try {
            const result = await persistBoardUpdate(
              identity.db,
              {
                boardId,
                generation,
                actorId: user.userId,
                updateId,
                bytes,
              },
              limits,
            )
            Y.applyUpdate(room.doc, result.state)
            send(
              socket,
              JSON.stringify({
                type: 'durable-receipt',
                version: COLLABORATION_PROTOCOL_VERSION,
                boardId,
                generation,
                clientUpdateId: updateId,
                sequence: result.sequence,
              }),
            )
          } catch (error) {
            if (error instanceof HttpError) {
              if (error.status === 403 || error.status === 404)
                return socket.close(4003, 'Board access changed')
              if (error.status === 409)
                return socket.close(4004, 'Board generation changed')
            }
            send(
              socket,
              JSON.stringify({
                type: 'save-failed',
                clientUpdateId: updateId,
                retryable: transientDatabaseError(error),
              }),
            )
          }
        })
        room.pending = write.catch(() => undefined)
        await write
        return
      }
      if (type !== SYNC) throw new Error('Unknown message type')
      const subtype = decoding.readVarUint(decoder)
      const bytes = decoding.readVarUint8Array(decoder)
      if (decoding.hasContent(decoder)) throw new Error('Trailing sync bytes')
      if (subtype === syncProtocol.messageYjsSyncStep1) {
        if (Date.now() >= session.expiresAt)
          return socket.close(4001, 'Session expired')
        const loaded = await loadBoardDocument(
          identity.db,
          boardId,
          session.user.userId,
        )
        if (loaded.role !== session.role)
          return socket.close(4003, 'Board access changed')
        if (loaded.generation !== room.generation)
          return socket.close(4004, 'Board generation changed')
        if (socket.readyState !== WebSocket.OPEN) return
        Y.applyUpdate(room.doc, loaded.state)
        send(
          socket,
          frame(SYNC, (encoder) =>
            syncProtocol.writeSyncStep2(encoder, room.doc, bytes),
          ),
        )
      } else if (
        subtype === syncProtocol.messageYjsSyncStep2 ||
        subtype === syncProtocol.messageYjsUpdate
      ) {
        socket.close(
          session.role === 'VIEWER' ? 4003 : 1008,
          'Write envelope required',
        )
      } else {
        throw new Error('Unknown sync type')
      }
    }

    socket.on('message', (data, binary) => {
      if (stopping) return
      if (!Buffer.isBuffer(data)) return socket.close(1003)
      pendingBytes += data.length
      if (++messageCount > 600 || pendingBytes > MAX_PENDING_BYTES)
        return socket.terminate()
      const message = queue
        .then(async () => {
          if (socket.readyState === WebSocket.OPEN) await receive(data, binary)
        })
        .catch((error: unknown) => {
          if (error instanceof HttpError)
            socket.close(
              error.status === 401 ? 4001 : error.status === 404 ? 4003 : 1011,
            )
          else if (transientDatabaseError(error)) socket.close(1011)
          else socket.close(1008, 'Invalid collaboration message')
        })
        .finally(() => {
          pendingBytes -= data.length
          messages.delete(message)
        })
      queue = message
      messages.add(message)
    })
  })

  return async () => {
    stopping = true
    unsubscribe?.()
    await Promise.all(messages)
    for (const socket of wss.clients) socket.terminate()
    for (const [boardId, room] of rooms) disposeRoom(boardId, room)
    wss.close()
    server.off('upgrade', upgrade)
  }
}
