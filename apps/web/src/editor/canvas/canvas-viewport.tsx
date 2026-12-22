import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useStore } from 'zustand'
import { CanvasStage } from './canvas-stage'
import { CanvasToolbar } from './canvas-toolbar'
import type { DocumentAdapter } from './document-adapter'
import { PropertiesPanel } from './properties-panel'
import { TextEditorOverlay } from './text-editor-overlay'
import { useCanvasGestures } from './use-canvas-gestures'
import { useCanvasInteractions } from './use-canvas-interactions'
import { useEditorShortcuts } from './use-editor-shortcuts'
import { createViewportStore } from './viewport-store'
import { ZoomControls } from './zoom-controls'
import { cn } from '@/lib/utils'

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

export function CanvasViewport({ document }: { document: DocumentAdapter }) {
  const host = useRef<HTMLDivElement>(null)
  const [store] = useState(createViewportStore)
  const tool = useStore(store, (state) => state.tool)
  useCanvasGestures(host, store)
  const { cancel } = useCanvasInteractions(host, store, document)
  useEditorShortcuts({ store, document, cancelInteraction: cancel })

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
        aria-description="Draw with the selected tool, click to select, drag to move. Hold space or use the hand tool to pan. Use the mouse wheel or pinch to zoom."
        tabIndex={0}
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
        <CanvasStage store={store} document={document} />
      </div>

      <CanvasToolbar store={store} document={document} />
      <PropertiesPanel store={store} document={document} />
      <TextEditorOverlay
        store={store}
        document={document}
        onDone={() => host.current?.focus({ preventScroll: true })}
      />

      <CanvasStatus store={store} document={document} />
      <div className="absolute bottom-3 right-3 z-10 sm:bottom-4 sm:right-4">
        <ZoomControls store={store} document={document} />
      </div>
    </section>
  )
}
