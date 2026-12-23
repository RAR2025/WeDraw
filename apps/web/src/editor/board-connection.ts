import {
  AWARENESS,
  DURABLE_UPDATE,
  COLLAB_HEARTBEAT_MS,
  COLLAB_SOCKET_PATH,
  COLLABORATION_PROTOCOL_VERSION,
  MAX_COLLAB_FRAME,
  SYNC,
  collaborationControlSchema,
  collaboratorSchema,
  type BoardRole,
  type Collaborator,
} from '@wedraw/shared'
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

export type SaveStatus = 'Saving' | 'Saved' | 'Offline' | 'Save failed'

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
  onSaveStatus,
}: {
  boardId: string
  doc: Doc
  getToken?:
    | ((forceRefresh: boolean) => Promise<string | undefined>)
    | undefined
  onStatus: (status: ConnectionStatus, role?: BoardRole) => void
  onSaveStatus: (status: SaveStatus) => void
  onPeers: (peers: (Collaborator & { clientId: number })[]) => void
}) {
  const awareness = new Awareness(doc)
  awareness.setLocalState(null)
  const remoteOrigin = Symbol('collaboration')
  let socket: WebSocket | undefined
  let stopped = false
  let canSend = false
  let generation: number | undefined
  let role: BoardRole | undefined
  let attempts = 0
  let retry: ReturnType<typeof setTimeout> | undefined
  let watchdog: ReturnType<typeof setTimeout> | undefined
  let presenceTimer: ReturnType<typeof setTimeout> | undefined
  let cursor: Point | null = null
  let forceRefresh = false
  const pending: { id: string; bytes: Uint8Array }[] = []
  let waiting = false
  let saveRejected = false
  let saveAttempts = 0
  let saveTimer: ReturnType<typeof setTimeout> | undefined

  function flush() {
    if (
      !canSend ||
      generation === undefined ||
      role === 'VIEWER' ||
      waiting ||
      saveRejected ||
      saveTimer !== undefined
    )
      return
    const next = pending[0]
    if (!next) {
      onSaveStatus('Saved')
      return
    }
    waiting = true
    onSaveStatus('Saving')
    const currentGeneration = generation
    send(DURABLE_UPDATE, (encoder) => {
      encoding.writeVarUint(encoder, currentGeneration)
      encoding.writeVarString(encoder, next.id)
      encoding.writeVarUint8Array(encoder, next.bytes)
    })
    saveTimer = setTimeout(() => socket?.close(), 20_000)
  }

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
    if (role && role !== 'VIEWER' && origin !== remoteOrigin) {
      pending.push({ id: crypto.randomUUID(), bytes: update })
      flush()
    }
  }
  doc.on('update', sendUpdate)

  function reconnect() {
    onStatus('Reconnecting')
    onSaveStatus('Offline')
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
      void (getToken ? getToken(forceRefresh) : Promise.resolve(undefined))
        .then((token) => {
          if (stopped || peer.readyState !== WebSocket.OPEN) return
          peer.send(
            JSON.stringify({
              type: 'authenticate',
              version: COLLABORATION_PROTOCOL_VERSION,
              boardId,
              token,
              clientId: awareness.clientID,
              generation,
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
            control.type === 'durable-receipt' ||
            control.type === 'save-failed'
          ) {
            if (!waiting || pending[0]?.id !== control.clientUpdateId) return
            if (
              control.type === 'durable-receipt' &&
              (control.boardId !== boardId || control.generation !== generation)
            )
              throw new Error('Invalid receipt context')
            clearTimeout(saveTimer)
            saveTimer = undefined
            waiting = false
            if (control.type === 'durable-receipt') {
              pending.shift()
              saveAttempts = 0
              flush()
            } else {
              onSaveStatus('Save failed')
              saveRejected = !control.retryable
              if (control.retryable) {
                const backoff = Math.min(
                  10_000,
                  500 * 2 ** Math.min(saveAttempts++, 5),
                )
                saveTimer = setTimeout(
                  () => {
                    saveTimer = undefined
                    flush()
                  },
                  backoff * (0.5 + Math.random() * 0.5),
                )
              }
            }
            return
          }
          if (ready || (role && role !== control.role)) {
            peer.close(4003)
            return
          }
          if (generation !== undefined && generation !== control.generation) {
            peer.close(4004)
            return
          }
          ready = true
          generation = control.generation
          role = control.role
          awareness.setLocalState({ ...control.user, cursor })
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
        if (
          subtype !== sync.messageYjsSyncStep2 &&
          subtype !== sync.messageYjsUpdate
        )
          throw new Error('Unknown sync type')
        applyUpdate(doc, bytes, remoteOrigin)
        if (subtype === sync.messageYjsSyncStep2) {
          attempts = 0
          forceRefresh = false
          canSend = true
          onStatus('Connected', role)
          if (saveRejected) onSaveStatus('Save failed')
          else flush()
        }
      } catch {
        peer.close(4008)
      }
    }

    peer.onclose = ({ code }) => {
      if (stopped) return
      canSend = false
      waiting = false
      clearTimeout(saveTimer)
      saveTimer = undefined
      clearTimeout(watchdog)
      removeAwarenessStates(
        awareness,
        [...awareness.getStates().keys()],
        remoteOrigin,
      )
      if ([4003, 4004, 1008, 1009, 4008].includes(code))
        onSaveStatus('Save failed')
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
      clearTimeout(saveTimer)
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
