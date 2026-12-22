import {
  AWARENESS,
  COLLAB_HEARTBEAT_MS,
  COLLAB_SOCKET_PATH,
  COLLABORATION_PROTOCOL_VERSION,
  MAX_COLLAB_FRAME,
  SYNC,
  collaborationControlSchema,
  collaboratorSchema,
  type BoardRole,
  type Collaborator,
} from '@collabdraw/shared'
import * as decoding from 'lib0/decoding'
import * as encoding from 'lib0/encoding'
import {
  Awareness,
  applyAwarenessUpdate,
  encodeAwarenessUpdate,
  removeAwarenessStates,
} from 'y-protocols/awareness'
import * as sync from 'y-protocols/sync'
import { Doc, applyUpdate } from 'yjs'
import type { Point } from './canvas/viewport-math'

export type ConnectionStatus =
  | 'Connecting'
  | 'Connected'
  | 'Reconnecting'
  | 'Access changed'
  | 'Board session ended'
  | 'Connection rejected'

function socketUrl() {
  const api = new URL(
    import.meta.env.VITE_API_BASE_URL || '/api',
    window.location.href,
  )
  const url = new URL(COLLAB_SOCKET_PATH, api.origin)
  url.protocol = api.protocol === 'https:' ? 'wss:' : 'ws:'
  return url
}

export function connectBoard({
  boardId,
  doc,
  getToken,
  onStatus,
  onPeers,
}: {
  boardId: string
  doc: Doc
  getToken: (forceRefresh: boolean) => Promise<string>
  onStatus: (status: ConnectionStatus, role?: BoardRole) => void
  onPeers: (peers: (Collaborator & { clientId: number })[]) => void
}) {
  const awareness = new Awareness(doc)
  awareness.setLocalState(null)
  const remoteOrigin = Symbol('collaboration')
  let socket: WebSocket | undefined
  let stopped = false
  let canSend = false
  let roomId: string | undefined
  let role: BoardRole | undefined
  let attempts = 0
  let retry: ReturnType<typeof setTimeout> | undefined
  let watchdog: ReturnType<typeof setTimeout> | undefined
  let presenceTimer: ReturnType<typeof setTimeout> | undefined
  let cursor: Point | null = null
  let forceRefresh = false

  function send(type: number, write: (encoder: encoding.Encoder) => void) {
    if (socket?.readyState !== WebSocket.OPEN) return
    const encoder = encoding.createEncoder()
    encoding.writeVarUint(encoder, type)
    write(encoder)
    const bytes = encoding.toUint8Array(encoder)
    if (bytes.length > MAX_COLLAB_FRAME) socket.close(4008)
    else if (socket.bufferedAmount > 2 * MAX_COLLAB_FRAME) socket.close()
    else socket.send(bytes)
  }

  function publishPresence() {
    if (awareness.getLocalState())
      awareness.setLocalStateField('cursor', cursor)
  }

  awareness.on('update', (_event: unknown, origin: unknown) => {
    if (origin === 'local' && awareness.getLocalState()) {
      send(AWARENESS, (encoder) =>
        encoding.writeVarUint8Array(
          encoder,
          encodeAwarenessUpdate(awareness, [awareness.clientID]),
        ),
      )
    }
  })
  awareness.on('change', () => {
    if (stopped) return
    onPeers(
      [...awareness.getStates()].flatMap(([clientId, state]) => {
        const peer = collaboratorSchema.safeParse(state)
        return peer.success ? [{ ...peer.data, clientId }] : []
      }),
    )
  })

  function sendUpdate(update: Uint8Array, origin: unknown) {
    if (canSend && role !== 'VIEWER' && origin !== remoteOrigin) {
      send(SYNC, (encoder) => sync.writeUpdate(encoder, update))
    }
  }
  doc.on('update', sendUpdate)

  function reconnect() {
    onStatus('Reconnecting')
    const delay = Math.min(10_000, 500 * 2 ** Math.min(attempts++, 5))
    retry = setTimeout(open, delay * (0.5 + Math.random() * 0.5))
  }

  function open() {
    if (stopped) return
    let peer: WebSocket
    try {
      const url = socketUrl()
      if (
        url.protocol === 'ws:' &&
        !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
      ) {
        onStatus('Connection rejected')
        return
      }
      peer = new WebSocket(url)
    } catch {
      onStatus('Connection rejected')
      return
    }
    socket = peer
    peer.binaryType = 'arraybuffer'
    let ready = false

    function resetWatchdog(duration: number) {
      clearTimeout(watchdog)
      watchdog = setTimeout(() => peer.close(), duration)
    }
    resetWatchdog(10_000)

    peer.onopen = () => {
      void getToken(forceRefresh)
        .then((token) => {
          if (stopped || peer.readyState !== WebSocket.OPEN) return
          peer.send(
            JSON.stringify({
              type: 'authenticate',
              version: COLLABORATION_PROTOCOL_VERSION,
              boardId,
              token,
              clientId: awareness.clientID,
              roomId,
            }),
          )
        })
        .catch(() => peer.close())
    }

    peer.onmessage = ({ data }: MessageEvent<string | ArrayBuffer>) => {
      if (stopped || peer.readyState !== WebSocket.OPEN) return
      resetWatchdog(COLLAB_HEARTBEAT_MS * 3)
      try {
        if (typeof data === 'string') {
          const control = collaborationControlSchema.parse(JSON.parse(data))
          if (control.type === 'heartbeat') return
          if (
            ready ||
            (roomId && (roomId !== control.roomId || role !== control.role))
          ) {
            peer.close(4003)
            return
          }
          ready = true
          roomId = control.roomId
          role = control.role
          awareness.setLocalState({ ...control.user, cursor })
          if (role === 'VIEWER')
            send(SYNC, (encoder) => sync.writeSyncStep1(encoder, doc))
          return
        }
        if (!ready || data.byteLength > MAX_COLLAB_FRAME)
          throw new Error('Invalid frame')
        const decoder = decoding.createDecoder(new Uint8Array(data))
        const type = decoding.readVarUint(decoder)
        if (type === AWARENESS) {
          const bytes = decoding.readVarUint8Array(decoder)
          if (decoding.hasContent(decoder))
            throw new Error('Trailing awareness bytes')
          applyAwarenessUpdate(awareness, bytes, remoteOrigin)
          return
        }
        if (type !== SYNC) throw new Error('Unknown message type')
        const subtype = decoding.readVarUint(decoder)
        const bytes = decoding.readVarUint8Array(decoder)
        if (decoding.hasContent(decoder)) throw new Error('Trailing sync bytes')
        if (subtype === sync.messageYjsSyncStep1 && role !== 'VIEWER') {
          send(SYNC, (encoder) => sync.writeSyncStep2(encoder, doc, bytes))
          canSend = true
          send(SYNC, (encoder) => sync.writeSyncStep1(encoder, doc))
          return
        }
        if (
          subtype !== sync.messageYjsSyncStep2 &&
          subtype !== sync.messageYjsUpdate
        )
          throw new Error('Unknown sync type')
        applyUpdate(doc, bytes, remoteOrigin)
        if (subtype === sync.messageYjsSyncStep2) {
          attempts = 0
          forceRefresh = false
          onStatus('Connected', role)
        }
      } catch {
        peer.close(4008)
      }
    }

    peer.onclose = ({ code }) => {
      if (stopped) return
      canSend = false
      clearTimeout(watchdog)
      removeAwarenessStates(
        awareness,
        [...awareness.getStates().keys()],
        remoteOrigin,
      )
      if (code === 4003) onStatus('Access changed')
      else if (code === 4004) onStatus('Board session ended')
      else if ([1008, 1009, 4008].includes(code))
        onStatus('Connection rejected')
      else {
        forceRefresh ||= code === 4001
        reconnect()
      }
    }
  }

  retry = setTimeout(open, 0)
  return {
    setCursor(point: Point | null) {
      cursor = point
      if (presenceTimer !== undefined) return
      presenceTimer = setTimeout(() => {
        presenceTimer = undefined
        publishPresence()
      }, 50)
    },
    destroy() {
      stopped = true
      clearTimeout(retry)
      clearTimeout(presenceTimer)
      const peer = socket
      if (peer?.readyState === WebSocket.CONNECTING) {
        // Let the handshake settle before closing, without sending credentials.
        peer.onopen = () => {
          clearTimeout(watchdog)
          peer.close()
        }
      } else {
        clearTimeout(watchdog)
        peer?.close()
      }
      doc.off('update', sendUpdate)
      awareness.destroy()
    },
  }
}
