import { useEffect, useState } from 'react'
import type { User } from 'firebase/auth'
import type { BoardRole, Collaborator } from '@wedraw/shared'
import { Doc, applyUpdate } from 'yjs'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import {
  connectBoard,
  type ConnectionStatus,
  type SaveStatus,
} from './board-connection'
import { CanvasViewport } from './canvas/canvas-viewport'
import {
  createDocumentAdapter,
  type DocumentAdapter,
} from './canvas/document-adapter'

export function CollaborativeCanvas({
  boardId,
  user,
  initialGuestUpdate,
}: {
  boardId: string
  user: User | null
  initialGuestUpdate?: Uint8Array
}) {
  const [status, setStatus] = useState<ConnectionStatus>('Connecting')
  const [saveStatus, setSaveStatus] = useState<SaveStatus>()
  const [role, setRole] = useState<BoardRole>()
  const [peers, setPeers] = useState<(Collaborator & { clientId: number })[]>(
    [],
  )
  const [canvas, setCanvas] = useState<{
    document: DocumentAdapter
    connection: ReturnType<typeof connectBoard>
    clientId: number
  }>()

  useEffect(() => {
    const doc = new Doc()
    if (initialGuestUpdate) {
      applyUpdate(doc, initialGuestUpdate, Symbol('guest-import'))
    }
    const document = createDocumentAdapter(doc)
    const connection = connectBoard({
      boardId,
      doc,
      getToken: user ? (refresh) => user.getIdToken(refresh) : undefined,
      onStatus(next, currentRole) {
        setStatus(next)
        if (currentRole) setRole(currentRole)
      },
      onPeers: setPeers,
      onSaveStatus: setSaveStatus,
    })
    setCanvas({ document, connection, clientId: doc.clientID })
    return () => {
      connection.destroy()
      document.destroy()
      doc.destroy()
    }
  }, [boardId, user, initialGuestUpdate])

  const terminal =
    status === 'Access changed' ||
    status === 'Board session ended' ||
    status === 'Connection rejected'
  const users = [...new Map(peers.map((peer) => [peer.userId, peer])).values()]

  return (
    <>
      <div className="flex min-h-9 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-border bg-card px-3 py-1 text-xs sm:px-4">
        <div
          role="status"
          aria-label="Collaboration connection"
          className="flex shrink-0 items-center gap-2 text-foreground"
        >
          <span
            aria-hidden="true"
            className={cn(
              'size-2 rounded-full',
              status === 'Connected'
                ? 'bg-success'
                : terminal
                  ? 'bg-danger'
                  : 'bg-warning',
            )}
          />
          {status}
        </div>
        {role !== 'VIEWER' && saveStatus && (
          <div
            role="status"
            aria-label="Save status"
            className={cn(
              'shrink-0 text-muted',
              saveStatus === 'Save failed' && 'text-danger',
            )}
          >
            {saveStatus}
          </div>
        )}
        {role === 'VIEWER' && (
          <span className="shrink-0 text-muted">View only</span>
        )}
        {users.length > 0 && (
          <ul
            aria-label="Connected users"
            className="flex min-w-0 flex-wrap items-center gap-1 overflow-hidden"
          >
            {users.map((peer) => (
              <li
                key={peer.userId}
                className="flex max-w-40 items-center gap-1.5 rounded-md bg-secondary px-2 py-0.5"
                title={peer.name}
              >
                <span
                  aria-hidden="true"
                  className="size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: peer.color }}
                />
                <span className="truncate">{peer.name}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {terminal ? (
        <div className="grid flex-1 place-content-center gap-3 p-4 text-center">
          <p role="alert">
            {status === 'Access changed'
              ? 'Board access was denied or your permissions changed.'
              : status === 'Board session ended'
                ? 'This board has a newer document. Reload to open it.'
                : 'The server rejected a collaboration message.'}
          </p>
          <Button variant="outline" onClick={() => window.location.reload()}>
            Reload board
          </Button>
        </div>
      ) : canvas && role ? (
        <CanvasViewport
          document={canvas.document}
          readOnly={role === 'VIEWER'}
          peers={peers.filter(({ clientId }) => clientId !== canvas.clientId)}
          onCursor={canvas.connection.setCursor}
        />
      ) : (
        <div
          className="flex-1"
          aria-busy="true"
          aria-label="Synchronizing board"
        />
      )}
    </>
  )
}
