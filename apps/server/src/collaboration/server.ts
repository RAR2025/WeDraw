import { randomUUID } from 'node:crypto'
import type { IncomingMessage, Server } from 'node:http'
import type { Duplex } from 'node:stream'
import {
  AWARENESS,
  COLLAB_HEARTBEAT_MS,
  COLLAB_SOCKET_PATH,
  MAX_COLLAB_FRAME,
  SYNC,
  collaborationAuthSchema,
  collaborationCursorSchema,
  type BoardRole,
  type Collaborator,
} from '@collabdraw/shared'
import * as decoding from 'lib0/decoding'
import * as encoding from 'lib0/encoding'
import * as awarenessProtocol from 'y-protocols/awareness'
import * as syncProtocol from 'y-protocols/sync'
import WebSocket, { WebSocketServer } from 'ws'
import * as Y from 'yjs'
import { findBoardRole } from '../boards/authorization.js'
import { HttpError } from '../http-error.js'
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
}

type Room = {
  id: string
  doc: Y.Doc
  awareness: awarenessProtocol.Awareness
  peers: Map<WebSocket, number>
  snapshot: Uint8Array
  idle?: ReturnType<typeof setTimeout>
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

function createRoom(): Room {
  const doc = new Y.Doc()
  const awareness = new awarenessProtocol.Awareness(doc)
  awareness.setLocalState(null)
  const room: Room = {
    id: randomUUID(),
    doc,
    awareness,
    peers: new Map(),
    snapshot: Y.encodeStateAsUpdate(doc),
  }
  doc.on('update', (update: Uint8Array, source: unknown) => {
    const data = frame(SYNC, (encoder) =>
      syncProtocol.writeUpdate(encoder, update),
    )
    for (const peer of room.peers.keys()) if (peer !== source) send(peer, data)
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

function applyDocumentUpdate(room: Room, bytes: Uint8Array, source: WebSocket) {
  // Validate on a disposable doc so a failed update cannot partially mutate the room.
  const candidate = new Y.Doc()
  try {
    Y.applyUpdate(candidate, room.snapshot)
    Y.applyUpdate(candidate, bytes)
    if (candidate.store.pendingStructs || candidate.store.pendingDs)
      throw new Error('Missing update dependencies')
    const snapshot = Y.encodeStateAsUpdate(candidate)
    if (snapshot.length > MAX_COLLAB_FRAME - 32)
      throw new Error('Board is too large')
    room.snapshot = snapshot
    Y.applyUpdate(room.doc, bytes, source)
  } finally {
    candidate.destroy()
  }
}

export function attachCollaboration(
  server: Server,
  identity: IdentityOptions,
  origins: string[],
) {
  const rooms = new Map<string, Room>()
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_COLLAB_FRAME,
    perMessageDeflate: false,
  })
  const upgrade = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    if (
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
      const { room, clientId } = session
      room.peers.delete(socket)
      awarenessProtocol.removeAwarenessStates(
        room.awareness,
        [clientId],
        socket,
      )
      room.awareness.meta.delete(clientId)
      if (room.peers.size === 0 && rooms.get(boardId) === room) {
        room.idle = setTimeout(() => disposeRoom(boardId, room), ROOM_IDLE_MS)
      }
    })

    async function receive(data: Buffer, binary: boolean) {
      if (!session) {
        if (binary || data.length > 9000)
          throw new Error('Invalid authentication frame')
        const auth = collaborationAuthSchema.parse(JSON.parse(data.toString()))
        const { user, expiresAt } = await resolveIdentity(identity, auth.token)
        const role = await findBoardRole(identity.db, auth.boardId, user.id)
        if (socket.readyState !== WebSocket.OPEN) return
        if (!role) return socket.close(4003, 'Board access denied')
        if (Date.now() >= expiresAt)
          return socket.close(4001, 'Session expired')
        boardId = auth.boardId
        let room = rooms.get(boardId)
        if (auth.roomId && room?.id !== auth.roomId)
          return socket.close(4004, 'Board session ended')
        if (!room) {
          if (rooms.size >= 64) return socket.close(1013, 'Collaboration busy')
          room = createRoom()
          rooms.set(boardId, room)
        }
        if (
          room.peers.size >= 32 ||
          [...room.peers.values()].includes(auth.clientId) ||
          auth.clientId === room.awareness.clientID
        )
          return socket.close(1013, 'Collaboration busy')
        clearTimeout(deadline)
        clearTimeout(room.idle)
        const name = (
          user.displayName ||
          user.email?.split('@')[0] ||
          'Collaborator'
        ).slice(0, 160)
        const color = COLORS[parseInt(user.id.slice(0, 8), 16) % COLORS.length]!
        session = {
          room,
          clientId: auth.clientId,
          role,
          expiresAt,
          user: { userId: user.id, name, color },
        }
        room.peers.set(socket, auth.clientId)
        send(
          socket,
          JSON.stringify({
            type: 'ready',
            roomId: room.id,
            role,
            user: session.user,
          }),
        )
        if (role !== 'VIEWER')
          send(
            socket,
            frame(SYNC, (encoder) =>
              syncProtocol.writeSyncStep1(encoder, room.doc),
            ),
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
      if (type !== SYNC) throw new Error('Unknown message type')
      const subtype = decoding.readVarUint(decoder)
      const bytes = decoding.readVarUint8Array(decoder)
      if (decoding.hasContent(decoder)) throw new Error('Trailing sync bytes')
      if (
        subtype !== syncProtocol.messageYjsSyncStep1 &&
        subtype !== syncProtocol.messageYjsSyncStep2 &&
        subtype !== syncProtocol.messageYjsUpdate
      )
        throw new Error('Unknown sync type')
      if (!(await authorized())) return
      if (subtype === syncProtocol.messageYjsSyncStep1) {
        send(
          socket,
          frame(SYNC, (encoder) =>
            syncProtocol.writeSyncStep2(encoder, room.doc, bytes),
          ),
        )
      } else if (session.role === 'VIEWER') {
        socket.close(4003, 'Board is read only')
      } else {
        applyDocumentUpdate(room, bytes, socket)
      }
    }

    socket.on('message', (data, binary) => {
      if (!Buffer.isBuffer(data)) return socket.close(1003)
      pendingBytes += data.length
      if (++messageCount > 600 || pendingBytes > MAX_PENDING_BYTES)
        return socket.terminate()
      queue = queue
        .then(async () => {
          if (socket.readyState === WebSocket.OPEN) await receive(data, binary)
        })
        .catch((error: unknown) => {
          if (error instanceof HttpError)
            socket.close(error.status === 401 ? 4001 : 1011)
          else socket.close(1008, 'Invalid collaboration message')
        })
        .finally(() => {
          pendingBytes -= data.length
        })
    })
  })

  return () => {
    server.off('upgrade', upgrade)
    for (const socket of wss.clients) socket.terminate()
    for (const [boardId, room] of rooms) disposeRoom(boardId, room)
    wss.close()
  }
}
