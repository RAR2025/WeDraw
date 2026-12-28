import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { MousePointer2 } from 'lucide-react'
import type { Collaborator, CommentThread } from '@wedraw/shared'
import { screenToWorld, worldToScreen, type Point } from './viewport-math'
import { useStore } from 'zustand'
import { CanvasStage } from './canvas-stage'
import { CanvasToolbar } from './canvas-toolbar'
import type { DocumentAdapter } from './document-adapter'
import { defaultStrokeFor } from './element-model'
import { PropertiesPanel } from './properties-panel'
import { TextEditorOverlay } from './text-editor-overlay'
import { useCanvasGestures } from './use-canvas-gestures'
import { useCanvasInteractions } from './use-canvas-interactions'
import { useEditorShortcuts } from './use-editor-shortcuts'
import { createViewportStore } from './viewport-store'
import { ZoomControls } from './zoom-controls'
import { CommentPins, CommentPlacementOverlay } from './comment-overlay'
import { useTheme } from '@/theme/theme'
import { cn } from '@/lib/utils'
import type { Tool } from './viewport-store'
import type { ElementStyle, ElementType } from './element-model'
import type { Viewport } from './viewport-math'

function CanvasStatus({
  store,
  document,
}: {
  store: ReturnType<typeof createViewportStore>
  document: DocumentAdapter
}) {
  const elements = useSyncExternalStore(
    document.subscribe,
    document.getSnapshot,
  )
  const selected = useStore(store, (state) => state.selectedIds.length)
  return (
    <div className="absolute bottom-3 left-3 z-10 hidden items-center gap-2 rounded-lg border border-border bg-card/90 px-2.5 py-1.5 text-[11px] text-muted shadow-sm backdrop-blur sm:bottom-4 sm:left-4 sm:flex">
      <span data-metric="element-count">
        {elements.length} element{elements.length === 1 ? '' : 's'}
      </span>
      {selected > 0 && (
        <span data-metric="selected-count">{selected} selected</span>
      )}
    </div>
  )
}

function RemoteCursors({
  store,
  peers,
}: {
  store: ReturnType<typeof createViewportStore>
  peers: (Collaborator & { clientId: number })[]
}) {
  const viewport = useStore(store, (state) => state.viewport)
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-10"
    >
      {peers.flatMap(({ clientId, cursor, color, name }) => {
        if (!cursor) return []
        const { x, y } = worldToScreen(cursor, viewport)
        return (
          <div
            key={clientId}
            data-remote-cursor={name}
            className="absolute left-0 top-0"
            style={{ transform: 'translate(' + x + 'px,' + y + 'px)' }}
          >
            <MousePointer2 className="size-5 fill-current" style={{ color }} />
            <span className="ml-4 block max-w-40 truncate rounded-md border border-border bg-card px-1.5 py-0.5 text-xs font-medium text-foreground shadow-sm">
              {name}
            </span>
          </div>
        )
      })}
    </div>
  )
}

export function CanvasViewport({
  document,
  readOnly,
  peers,
  onCursor,
  gridVisible = true,
  initialTool,
  onToolChange,
  initialViewport,
  initialDefaults,
  onViewportChange,
  onDefaultsChange,
  floatingHeader = false,
  comments,
  selectedCommentId = null,
  onSelectComment,
  placingComment = false,
  onPlaceComment,
  onCancelCommentPlacement,
  onSelectionChange,
}: {
  document: DocumentAdapter
  readOnly: boolean
  peers: (Collaborator & { clientId: number })[]
  onCursor: (point: Point | null) => void
  gridVisible?: boolean
  initialTool?: Tool
  onToolChange?: (tool: Tool) => void
  initialViewport?: Viewport
  initialDefaults?: ElementStyle
  onViewportChange?: (viewport: Viewport) => void
  onDefaultsChange?: (defaults: ElementStyle) => void
  floatingHeader?: boolean
  comments?: CommentThread[]
  selectedCommentId?: string | null
  onSelectComment?: (id: string) => void
  placingComment?: boolean
  onPlaceComment?: (target: {
    elementId: string | null
    elementType: ElementType | null
    x: number
    y: number
  }) => void
  onCancelCommentPlacement?: () => void
  onSelectionChange?: (ids: string[]) => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const { resolved } = useTheme()
  const [store] = useState(() => {
    const viewport = createViewportStore(defaultStrokeFor(resolved))
    if (readOnly) viewport.getState().setTool('pan')
    else if (initialTool) viewport.getState().setTool(initialTool)
    if (initialViewport) viewport.getState().setViewport(initialViewport)
    if (initialDefaults) viewport.getState().setDefaults(initialDefaults)
    return viewport
  })
  const tool = useStore(store, (state) => state.tool)
  useEffect(() => {
    if (!onToolChange) return
    onToolChange(store.getState().tool)
    return store.subscribe((state, previous) => {
      if (state.tool !== previous.tool) onToolChange(state.tool)
    })
  }, [store, onToolChange])

  useEffect(() => {
    if (!onViewportChange) return
    onViewportChange(store.getState().viewport)
    return store.subscribe((state, previous) => {
      if (state.viewport !== previous.viewport) onViewportChange(state.viewport)
    })
  }, [store, onViewportChange])

  useEffect(() => {
    if (!onDefaultsChange) return
    onDefaultsChange(store.getState().defaults)
    return store.subscribe((state, previous) => {
      if (state.defaults !== previous.defaults) onDefaultsChange(state.defaults)
    })
  }, [store, onDefaultsChange])
  useEffect(() => {
    if (!onSelectionChange) return
    onSelectionChange(store.getState().selectedIds)
    return store.subscribe((state, previous) => {
      if (state.selectedIds !== previous.selectedIds)
        onSelectionChange(state.selectedIds)
    })
  }, [store, onSelectionChange])

  useCanvasGestures(host, store)
  const { cancel } = useCanvasInteractions(host, store, document, readOnly)
  useEditorShortcuts({ store, document, cancelInteraction: cancel, readOnly })

  useEffect(() => {
    const state = store.getState()
    if (
      state.defaults.stroke !== '#000000' &&
      state.defaults.stroke !== '#ffffff'
    ) {
      return
    }
    const stroke = defaultStrokeFor(resolved)
    if (stroke !== state.defaults.stroke)
      state.setDefaults({ ...state.defaults, stroke })
  }, [resolved, store])

  useLayoutEffect(() => {
    const target = host.current
    if (!target) return

    function measure() {
      if (!target) return
      store
        .getState()
        .resize({ width: target.clientWidth, height: target.clientHeight })
    }

    const observer = new ResizeObserver(measure)
    observer.observe(target)
    measure()
    return () => observer.disconnect()
  }, [store])

  return (
    <section
      aria-label="Board canvas"
      className="relative isolate min-h-0 min-w-0 flex-1 overflow-hidden bg-background"
    >
      <div
        ref={host}
        role="region"
        aria-label="Canvas viewport"
        aria-description={
          readOnly
            ? 'Drag to pan. Use the mouse wheel or pinch to zoom.'
            : 'Draw with the selected tool, click to select, drag to move. Hold space or use the hand tool to pan. Use the mouse wheel or pinch to zoom.'
        }
        tabIndex={0}
        onPointerMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect()
          onCursor(
            screenToWorld(
              { x: event.clientX - rect.left, y: event.clientY - rect.top },
              store.getState().viewport,
            ),
          )
        }}
        onPointerLeave={() => onCursor(null)}
        onPointerCancel={() => onCursor(null)}
        data-canvas-viewport
        data-tool={tool}
        className={cn(
          'absolute inset-0 touch-none overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
          tool === 'pan'
            ? 'cursor-grab data-[gesture=dragging]:cursor-grabbing'
            : tool === 'select'
              ? 'cursor-default'
              : tool === 'text'
                ? 'cursor-text'
                : tool === 'eraser'
                  ? 'cursor-cell'
                  : 'cursor-crosshair',
        )}
      >
        <CanvasStage
          store={store}
          document={document}
          gridVisible={gridVisible}
        />
        <RemoteCursors store={store} peers={peers} />
        {comments && comments.length > 0 && onSelectComment && (
          <CommentPins
            store={store}
            document={document}
            threads={comments}
            selectedId={selectedCommentId}
            onSelect={onSelectComment}
          />
        )}
        {placingComment && onPlaceComment && onCancelCommentPlacement && (
          <CommentPlacementOverlay
            hostRef={host}
            store={store}
            document={document}
            onPlace={onPlaceComment}
            onCancel={onCancelCommentPlacement}
          />
        )}
      </div>

      {!readOnly && (
        <>
          <CanvasToolbar store={store} document={document} />
          <PropertiesPanel
            store={store}
            document={document}
            floatingHeader={floatingHeader}
          />
          <TextEditorOverlay
            store={store}
            document={document}
            onDone={() => host.current?.focus({ preventScroll: true })}
          />
        </>
      )}
      <CanvasStatus store={store} document={document} />
      <div className="absolute bottom-3 right-3 z-10 sm:bottom-4 sm:right-4">
        <ZoomControls store={store} document={document} />
      </div>
    </section>
  )
}
