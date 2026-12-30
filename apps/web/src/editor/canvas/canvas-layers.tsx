import type Konva from 'konva'
import {
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type Ref,
} from 'react'
import { Circle, Layer, Line, Rect } from 'react-konva'
import { useStore } from 'zustand'
import { useTheme } from '@/theme/theme'
import type { DocumentAdapter } from './document-adapter'
import type { CanvasElement, ElementGeometry } from './element-model'
import { ElementShape } from './element-renderer'
import {
  elementCorners,
  elementsBounds,
  handleWorldPoint,
  RESIZE_HANDLES,
  rotationHandleWorldPoint,
} from './element-geometry'
import type { ViewportStore } from './viewport-store'

type LayerRef = Ref<Konva.Layer>

function useCssColor(name: string) {
  const { resolved } = useTheme()
  const [color, setColor] = useState('#000000')
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const value = getComputedStyle(document.documentElement)
        .getPropertyValue(name)
        .trim()
      if (value) setColor(value)
    })
    return () => cancelAnimationFrame(frame)
  }, [name, resolved])
  return color
}

export function ShapeLayer({
  layerRef,
  store,
  document,
}: {
  layerRef: LayerRef
  store: ViewportStore
  document: DocumentAdapter
}) {
  const elements = useSyncExternalStore(
    document.subscribe,
    document.getSnapshot,
  )
  const hiddenIds = useStore(store, (state) => state.hiddenIds)
  const erasingIds = useStore(store, (state) => state.erasingIds)
  const hidden = useMemo(
    () => new Set([...hiddenIds, ...erasingIds]),
    [hiddenIds, erasingIds],
  )
  return (
    <Layer ref={layerRef} listening={false}>
      {elements
        .filter((element) => !hidden.has(element.id))
        .map((element) => (
          <ElementShape key={element.id} element={element} />
        ))}
    </Layer>
  )
}

function flatten(points: { x: number; y: number }[]) {
  return points.flatMap((point) => [point.x, point.y])
}

function selectionFrame(
  elements: readonly CanvasElement[],
): ElementGeometry | null {
  if (elements.length === 0) return null
  if (elements.length === 1) {
    const element = elements[0]!
    return {
      x: element.x,
      y: element.y,
      width: element.width,
      height: element.height,
      rotation: element.rotation,
    }
  }
  const bounds = elementsBounds(elements)
  return bounds ? { ...bounds, rotation: 0 } : null
}

export function SelectionOverlay({
  store,
  document,
}: {
  store: ViewportStore
  document: DocumentAdapter
}) {
  const elements = useSyncExternalStore(
    document.subscribe,
    document.getSnapshot,
  )
  const selectedIds = useStore(store, (state) => state.selectedIds)
  const preview = useStore(store, (state) => state.preview)
  const draft = useStore(store, (state) => state.draft)
  const marquee = useStore(store, (state) => state.marquee)
  const scale = useStore(store, (state) => state.viewport.scale)
  const primary = useCssColor('--primary')
  const card = useCssColor('--card')
  const marqueeFill = useCssColor('--canvas-marquee-fill')
  const marqueeStroke = useCssColor('--canvas-marquee-stroke')

  const selected = useMemo(() => {
    const ids = new Set(selectedIds)
    return (preview ?? elements).filter((element) => ids.has(element.id))
  }, [elements, preview, selectedIds])
  const frame = selectionFrame(selected)
  const lineWidth = 1.5 / scale
  const handleSize = 8 / scale

  return (
    <>
      {preview?.map((element) => (
        <ElementShape key={'preview-' + element.id} element={element} />
      ))}
      {frame && (
        <>
          {frame.rotation ? (
            <Line
              points={flatten(elementCorners(frame))}
              closed
              stroke={primary}
              strokeWidth={lineWidth}
              dash={[6 / scale, 4 / scale]}
              listening={false}
            />
          ) : (
            <Rect
              x={frame.x}
              y={frame.y}
              width={frame.width}
              height={frame.height}
              stroke={primary}
              strokeWidth={lineWidth}
              dash={[6 / scale, 4 / scale]}
              listening={false}
            />
          )}
          {selected.length > 1 &&
            selected.map((element) => (
              <Line
                key={element.id}
                points={flatten(elementCorners(element))}
                closed
                stroke={marqueeStroke}
                strokeWidth={2 / scale}
                lineJoin="round"
                listening={false}
              />
            ))}
          {RESIZE_HANDLES.map((handle) => {
            const point = handleWorldPoint(frame, handle)
            return (
              <Rect
                key={handle}
                x={point.x - handleSize / 2}
                y={point.y - handleSize / 2}
                width={handleSize}
                height={handleSize}
                fill={card}
                stroke={primary}
                strokeWidth={1 / scale}
                cornerRadius={2 / scale}
                listening={false}
              />
            )
          })}
          {(() => {
            const top = handleWorldPoint(frame, 'n')
            const rotate = rotationHandleWorldPoint(frame, 30 / scale)
            return (
              <>
                <Line
                  points={[top.x, top.y, rotate.x, rotate.y]}
                  stroke={primary}
                  strokeWidth={1 / scale}
                  listening={false}
                />
                <Circle
                  x={rotate.x}
                  y={rotate.y}
                  radius={5 / scale}
                  fill={card}
                  stroke={primary}
                  strokeWidth={lineWidth}
                  listening={false}
                />
              </>
            )
          })()}
        </>
      )}
      {draft?.element && <ElementShape element={draft.element} />}
      {marquee && (
        <Rect
          x={marquee.x}
          y={marquee.y}
          width={marquee.width}
          height={marquee.height}
          fill={marqueeFill}
          stroke={marqueeStroke}
          strokeWidth={1 / scale}
          dash={[6 / scale, 4 / scale]}
          listening={false}
        />
      )}
    </>
  )
}
