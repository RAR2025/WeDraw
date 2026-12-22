import { Maximize, Minus, Plus, RotateCcw } from 'lucide-react'
import { useMemo, useSyncExternalStore } from 'react'
import { useStore } from 'zustand'
import { Button } from '@/components/ui/button'
import { getContentBounds, type DocumentAdapter } from './document-adapter'
import {
  fitViewport,
  MAX_ZOOM,
  MIN_ZOOM,
  resetViewport,
  viewportCenter,
  zoomViewport,
} from './viewport-math'
import type { ViewportStore } from './viewport-store'

export function ZoomControls({
  store,
  document,
}: {
  store: ViewportStore
  document: DocumentAdapter
}) {
  const scale = useStore(store, (state) => state.viewport.scale)
  const elements = useSyncExternalStore(
    document.subscribe,
    document.getSnapshot,
  )
  const bounds = useMemo(() => getContentBounds(elements), [elements])

  function zoomBy(factor: number) {
    const { size, viewport, setViewport } = store.getState()
    setViewport(
      zoomViewport(viewport, viewport.scale * factor, viewportCenter(size)),
    )
  }

  function reset() {
    const { size, setViewport } = store.getState()
    setViewport(resetViewport(size))
  }

  function fit() {
    if (!bounds) return
    const { size, setViewport } = store.getState()
    setViewport(fitViewport(bounds, size))
  }

  return (
    <div
      role="group"
      aria-label="Zoom controls"
      className="flex items-center gap-0.5 rounded-xl border border-border bg-card p-1 shadow-sm"
    >
      <Button
        variant="ghost"
        size="icon-sm"
        disabled={scale <= MIN_ZOOM}
        aria-label="Zoom out"
        title="Zoom out"
        onClick={() => zoomBy(0.8)}
      >
        <Minus size={17} aria-hidden="true" />
      </Button>
      <span
        aria-label="Zoom level"
        className="min-w-12 text-center text-xs font-semibold tabular-nums"
      >
        {Math.round(scale * 100)}%
      </span>
      <Button
        variant="ghost"
        size="icon-sm"
        disabled={scale >= MAX_ZOOM}
        aria-label="Zoom in"
        title="Zoom in"
        onClick={() => zoomBy(1.25)}
      >
        <Plus size={17} aria-hidden="true" />
      </Button>
      <div aria-hidden="true" className="mx-0.5 h-5 w-px bg-border" />
      <span
        title={
          bounds
            ? 'Fit all elements'
            : 'Fit is available when the canvas has elements'
        }
      >
        <Button
          variant="ghost"
          size="icon-sm"
          disabled={!bounds}
          aria-label="Fit all elements"
          onClick={fit}
        >
          <Maximize size={16} aria-hidden="true" />
        </Button>
      </span>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Reset viewport"
        title="Reset viewport"
        onClick={reset}
      >
        <RotateCcw size={16} aria-hidden="true" />
      </Button>
    </div>
  )
}
