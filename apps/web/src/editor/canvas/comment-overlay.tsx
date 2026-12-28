import { useEffect, useSyncExternalStore, type RefObject } from 'react'
import { TriangleAlert } from 'lucide-react'
import type { CommentThread } from '@wedraw/shared'
import { useStore } from 'zustand'
import { elementCorners, topmostElementAt } from './element-geometry'
import type { DocumentAdapter } from './document-adapter'
import type { ElementType } from './element-model'
import { screenToWorld, worldToScreen } from './viewport-math'
import type { ViewportStore } from './viewport-store'

function anchorPoint(
  thread: CommentThread,
  elements: ReturnType<DocumentAdapter['getSnapshot']>,
) {
  if (thread.elementId) {
    const element = elements.find((item) => item.id === thread.elementId)
    if (element) {
      const corners = elementCorners(element)
      return { point: corners[1] ?? corners[0]!, missing: false }
    }
    if (thread.anchorX !== null && thread.anchorY !== null) {
      return { point: { x: thread.anchorX, y: thread.anchorY }, missing: true }
    }
    return null
  }
  if (thread.anchorX === null || thread.anchorY === null) return null
  return { point: { x: thread.anchorX, y: thread.anchorY }, missing: false }
}

export function CommentPins({
  store,
  document,
  threads,
  selectedId,
  onSelect,
}: {
  store: ViewportStore
  document: DocumentAdapter
  threads: CommentThread[]
  selectedId: string | null
  onSelect: (id: string) => void
}) {
  const elements = useSyncExternalStore(
    document.subscribe,
    document.getSnapshot,
  )
  const viewport = useStore(store, (state) => state.viewport)
  const open = threads.filter((thread) => thread.resolvedAt === null)
  if (open.length === 0) return null

  return (
    <div
      aria-label="Comment pins"
      className="pointer-events-none absolute inset-0 z-20"
    >
      {open.map((thread, index) => {
        const anchor = anchorPoint(thread, elements)
        if (!anchor) return null
        const screen = worldToScreen(anchor.point, viewport)
        const active = thread.id === selectedId
        const label =
          'Comment ' +
          (index + 1) +
          ' from ' +
          thread.author.name +
          (anchor.missing ? ' (element deleted)' : '')
        return (
          <button
            key={thread.id}
            type="button"
            data-comment-pin={thread.id}
            aria-label={label}
            title={label}
            onClick={(event) => {
              event.stopPropagation()
              onSelect(thread.id)
            }}
            style={{ left: screen.x, top: screen.y }}
            className="pointer-events-auto absolute z-10 -translate-x-1/2 -translate-y-full rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <span
              aria-hidden="true"
              className={
                'relative flex size-8 items-center justify-center rounded-full rounded-bl-none border-2 border-card text-xs font-semibold shadow-md transition-transform hover:scale-105 ' +
                (anchor.missing
                  ? 'bg-card text-danger ring-1 ring-danger/50'
                  : active
                    ? 'bg-primary text-primary-foreground ring-2 ring-ring'
                    : 'bg-primary text-primary-foreground')
              }
            >
              {anchor.missing ? <TriangleAlert size={14} /> : index + 1}
            </span>
          </button>
        )
      })}
    </div>
  )
}

export function CommentPlacementOverlay({
  hostRef,
  store,
  document,
  onPlace,
  onCancel,
}: {
  hostRef: RefObject<HTMLDivElement | null>
  store: ViewportStore
  document: DocumentAdapter
  onPlace: (target: {
    elementId: string | null
    elementType: ElementType | null
    x: number
    y: number
  }) => void
  onCancel: () => void
}) {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      onCancel()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [onCancel])

  return (
    <div
      data-comment-placement
      role="presentation"
      className="absolute inset-0 z-30 cursor-crosshair"
      onPointerDown={(event) => {
        event.preventDefault()
        event.stopPropagation()
        const host = hostRef.current
        if (!host) return
        const rect = host.getBoundingClientRect()
        const viewport = store.getState().viewport
        const world = screenToWorld(
          { x: event.clientX - rect.left, y: event.clientY - rect.top },
          viewport,
        )
        const elements = document.getSnapshot()
        const element = topmostElementAt(
          elements,
          world,
          10 / Math.max(0.1, viewport.scale),
        )
        onPlace({
          elementId: element?.id ?? null,
          elementType: element?.type ?? null,
          x: world.x,
          y: world.y,
        })
      }}
    >
      <span className="pointer-events-none absolute left-1/2 top-4 -translate-x-1/2 rounded-full border border-border bg-card/95 px-3 py-1.5 text-xs font-medium shadow-lg backdrop-blur">
        Click an element or empty canvas to pin a comment · Esc to cancel
      </span>
    </div>
  )
}
