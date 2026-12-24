import type Konva from 'konva'
import { memo, useLayoutEffect, useRef } from 'react'
import { Layer, Stage } from 'react-konva'
import { useStore } from 'zustand'
import { SelectionOverlay, ShapeLayer } from './canvas-layers'
import type { DocumentAdapter } from './document-adapter'
import type { ViewportStore } from './viewport-store'
import type { Viewport } from './viewport-math'

const GRID_SPACING = 24
const GRID_DOT_RADIUS = 1.15

function GridBackdrop({
  store,
  visible,
}: {
  store: ViewportStore
  visible: boolean
}) {
  const viewport = useStore(store, (state) => state.viewport)
  if (!visible) return null
  const spacing = Math.max(GRID_SPACING * viewport.scale, 1)
  const radius = GRID_DOT_RADIUS * Math.min(1, viewport.scale)
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0"
      style={{
        backgroundImage:
          'radial-gradient(circle, var(--canvas-grid) ' +
          radius +
          'px, transparent ' +
          radius +
          'px)',
        backgroundSize: spacing + 'px ' + spacing + 'px',
        backgroundPosition: viewport.x + 'px ' + viewport.y + 'px',
      }}
    />
  )
}

export const CanvasStage = memo(function CanvasStage({
  store,
  document,
  gridVisible = true,
}: {
  store: ViewportStore
  document: DocumentAdapter
  gridVisible?: boolean
}) {
  const size = useStore(store, (state) => state.size)
  const shapes = useRef<Konva.Layer>(null)
  const overlay = useRef<Konva.Layer>(null)

  useLayoutEffect(() => {
    function applyViewport({ x, y, scale }: Viewport) {
      for (const layer of [shapes.current, overlay.current]) {
        layer?.setAttrs({ x, y, scaleX: scale, scaleY: scale })
      }
    }

    applyViewport(store.getState().viewport)
    return store.subscribe((state, previous) => {
      if (state.viewport !== previous.viewport) applyViewport(state.viewport)
    })
  }, [store])

  return (
    <>
      <GridBackdrop store={store} visible={gridVisible} />
      <div className="relative z-10">
        <Stage width={size.width} height={size.height}>
          <ShapeLayer layerRef={shapes} store={store} document={document} />
          <Layer ref={overlay}>
            <SelectionOverlay store={store} document={document} />
          </Layer>
        </Stage>
      </div>
    </>
  )
})
