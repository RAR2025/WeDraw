import { useCallback, useEffect, useRef, type RefObject } from 'react'
import {
  DEFAULT_TEXT_WIDTH,
  MIN_ELEMENT_SIZE,
  STICKY_SIZE,
  TEXT_LINE_HEIGHT,
  isLinear,
  isTextual,
  type CanvasElement,
  type ElementGeometry,
  type ElementType,
} from './element-model'
import {
  boundsIntersect,
  elementAABB,
  elementsBounds,
  handleWorldPoint,
  normalizeBox,
  resizeElement,
  RESIZE_HANDLES,
  rotateElements,
  rotationHandleWorldPoint,
  scaleElements,
  snapRotation,
  topmostElementAt,
  moveElements,
  type ResizeHandle,
} from './element-geometry'
import {
  createElement,
  draftToElement,
  geometryPatch,
  groupedIds,
} from './element-ops'
import type { DocumentAdapter } from './document-adapter'
import { normalizePoints, simplifyPoints } from './simplify'
import type { Point } from './viewport-math'
import { screenToWorld } from './viewport-math'
import type { ViewportStore } from './viewport-store'
import { isDrawingTool } from './viewport-store'

const HANDLE_HIT = 10
const ROTATE_HIT = 14
const MIN_DRAW = 2

type Interaction =
  | { mode: 'draw'; start: Point; points: Point[] }
  | { mode: 'marquee'; start: Point; base: string[] }
  | { mode: 'move'; start: Point; base: CanvasElement[] }
  | {
      mode: 'resize'
      handle: ResizeHandle
      base: CanvasElement[]
      frame: ElementGeometry
      single: boolean
    }
  | { mode: 'rotate'; center: Point; startAngle: number; base: CanvasElement[] }
  | { mode: 'erase'; erased: Set<string> }
  | null

function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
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

function samePoints(a: Point[], b: Point[]) {
  return (
    a.length === b.length &&
    a.every(
      (point, index) => point.x === b[index]?.x && point.y === b[index]?.y,
    )
  )
}

function sameGeometry(a: CanvasElement, b: CanvasElement | undefined) {
  if (!b) return false
  if (
    a.x !== b.x ||
    a.y !== b.y ||
    a.width !== b.width ||
    a.height !== b.height ||
    a.rotation !== b.rotation
  )
    return false
  return isLinear(a) && isLinear(b) ? samePoints(a.points, b.points) : true
}

export function useCanvasInteractions(
  ref: RefObject<HTMLDivElement | null>,
  store: ViewportStore,
  document: DocumentAdapter,
  readOnly: boolean,
) {
  const interaction = useRef<Interaction>(null)
  const captured = useRef<number | null>(null)

  const cancel = useCallback(() => {
    interaction.current = null
    const host = ref.current
    if (host && captured.current !== null) {
      if (host.hasPointerCapture(captured.current)) {
        host.releasePointerCapture(captured.current)
      }
      captured.current = null
    }
    store.getState().clearTransient()
  }, [ref, store])

  useEffect(() => {
    if (readOnly) return
    const host = ref.current
    if (!host) return
    const canvasHost: HTMLDivElement = host

    function worldPoint(event: { clientX: number; clientY: number }): Point {
      const rect = canvasHost.getBoundingClientRect()
      return screenToWorld(
        { x: event.clientX - rect.left, y: event.clientY - rect.top },
        store.getState().viewport,
      )
    }

    function tolerance() {
      return 6 / store.getState().viewport.scale
    }

    function release() {
      if (captured.current !== null) {
        if (canvasHost.hasPointerCapture(captured.current)) {
          canvasHost.releasePointerCapture(captured.current)
        }
        captured.current = null
      }
    }

    function openTextEditor(element: CanvasElement) {
      store.getState().setSelection([element.id])
      store.getState().setTool('select')
      store.getState().setEditing(element.id)
    }

    function eraseAt(world: Point, current: { erased: Set<string> }) {
      const hit = topmostElementAt(document.getSnapshot(), world, tolerance())
      if (!hit || current.erased.has(hit.id)) return
      current.erased.add(hit.id)
      store.getState().setErasingIds([...current.erased])
    }

    function pointerDown(event: PointerEvent) {
      if (event.button !== 0 || !event.isPrimary) return
      const state = store.getState()
      if (state.spaceHeld || state.tool === 'pan' || state.editingId) return
      event.preventDefault()
      canvasHost.setPointerCapture(event.pointerId)
      captured.current = event.pointerId
      canvasHost.focus({ preventScroll: true })

      const world = worldPoint(event)
      const elements = document.getSnapshot()
      const tool = state.tool

      if (tool === 'text') {
        const height = Math.max(state.defaults.fontSize * TEXT_LINE_HEIGHT, 1)
        const element = createElement({
          type: 'text',
          box: {
            x: world.x,
            y: world.y,
            width: DEFAULT_TEXT_WIDTH,
            height,
          },
          style: state.defaults,
        })
        element.order = document.getNextOrder()
        document.createElement(element)
        openTextEditor(element)
        release()
        return
      }

      if (tool === 'sticky') {
        const element = createElement({
          type: 'sticky',
          box: {
            x: world.x - STICKY_SIZE / 2,
            y: world.y - STICKY_SIZE / 2,
            width: STICKY_SIZE,
            height: STICKY_SIZE,
          },
          style: { ...state.defaults, fill: '#fef3c7', stroke: '#92400e' },
        })
        element.order = document.getNextOrder()
        document.createElement(element)
        openTextEditor(element)
        release()
        return
      }

      if (isDrawingTool(tool)) {
        store.getState().clearSelection()
        interaction.current = { mode: 'draw', start: world, points: [world] }
        store.getState().setDraft({
          tool,
          start: world,
          current: world,
          points: [world],
          element: null,
        })
        return
      }

      if (tool === 'eraser') {
        const current = { mode: 'erase' as const, erased: new Set<string>() }
        interaction.current = current
        eraseAt(world, current)
        return
      }

      const selected = elements.filter((element) =>
        state.selectedIds.includes(element.id),
      )
      const frame = selectionFrame(selected)
      if (frame) {
        const scale = state.viewport.scale
        const rotate = rotationHandleWorldPoint(frame, 30 / scale)
        if (distance(world, rotate) <= ROTATE_HIT / scale) {
          const center = {
            x: frame.x + frame.width / 2,
            y: frame.y + frame.height / 2,
          }
          interaction.current = {
            mode: 'rotate',
            center,
            startAngle: Math.atan2(world.y - center.y, world.x - center.x),
            base: selected,
          }
          return
        }
        for (const handle of RESIZE_HANDLES) {
          if (
            distance(world, handleWorldPoint(frame, handle)) <=
            HANDLE_HIT / scale
          ) {
            interaction.current = {
              mode: 'resize',
              handle,
              base: selected,
              frame,
              single: selected.length === 1,
            }
            return
          }
        }
      }

      const hit = topmostElementAt(elements, world, tolerance())
      if (hit) {
        const ids = groupedIds(elements, hit)
        const allSelected = ids.every((id) =>
          store.getState().selectedIds.includes(id),
        )
        if (event.shiftKey) {
          store.getState().toggleSelection(ids)
          if (allSelected) return
        } else if (!allSelected) {
          store.getState().setSelection(ids)
        }
        const next = store.getState().selectedIds
        interaction.current = {
          mode: 'move',
          start: world,
          base: elements.filter((element) => next.includes(element.id)),
        }
      } else {
        if (!event.shiftKey) store.getState().clearSelection()
        interaction.current = {
          mode: 'marquee',
          start: world,
          base: event.shiftKey ? store.getState().selectedIds : [],
        }
        store.getState().setMarquee({ ...world, width: 0, height: 0 })
      }
    }

    function pointerMove(event: PointerEvent) {
      const current = interaction.current
      if (!current || captured.current !== event.pointerId) return
      const world = worldPoint(event)
      const state = store.getState()

      if (current.mode === 'draw') {
        if (state.tool === 'freehand') {
          const last = current.points[current.points.length - 1]
          if (!last || distance(world, last) * state.viewport.scale >= 1) {
            current.points.push(world)
          }
        }
        const element = draftToElement({
          tool: state.tool as ElementType,
          start: current.start,
          current: world,
          points: current.points,
          constrained: event.shiftKey,
          style: state.defaults,
        })
        state.setDraft({
          tool: state.tool,
          start: current.start,
          current: world,
          points: [...current.points],
          element,
        })
        return
      }

      if (current.mode === 'marquee') {
        state.setMarquee(normalizeBox(current.start, world))
        return
      }

      if (current.mode === 'move') {
        let dx = world.x - current.start.x
        let dy = world.y - current.start.y
        if (event.shiftKey) {
          if (Math.abs(dx) >= Math.abs(dy)) dy = 0
          else dx = 0
        }
        state.setPreview(
          moveElements(current.base, { x: dx, y: dy }),
          current.base.map((element) => element.id),
        )
        return
      }

      if (current.mode === 'resize') {
        if (current.single) {
          const element = current.base[0]!
          state.setPreview(
            [
              resizeElement(element, current.handle, world, {
                keepAspect: event.shiftKey,
                minSize: MIN_ELEMENT_SIZE,
              }),
            ],
            [element.id],
          )
          return
        }
        const frame = current.frame
        const anchor = {
          x: current.handle.includes('w')
            ? frame.x + frame.width
            : current.handle.includes('e')
              ? frame.x
              : frame.x + frame.width / 2,
          y: current.handle.includes('n')
            ? frame.y + frame.height
            : current.handle.includes('s')
              ? frame.y
              : frame.y + frame.height / 2,
        }
        let scaleX =
          current.handle.includes('e') || current.handle.includes('w')
            ? Math.abs(world.x - anchor.x) / Math.max(frame.width, 0.001)
            : 1
        let scaleY =
          current.handle.includes('n') || current.handle.includes('s')
            ? Math.abs(world.y - anchor.y) / Math.max(frame.height, 0.001)
            : 1
        scaleX = clamp(scaleX, 0.02, 100)
        scaleY = clamp(scaleY, 0.02, 100)
        if (event.shiftKey && current.handle.length === 2) {
          const uniform = Math.max(scaleX, scaleY)
          scaleX = uniform
          scaleY = uniform
        }
        state.setPreview(
          scaleElements(current.base, anchor, scaleX, scaleY),
          current.base.map((element) => element.id),
        )
        return
      }

      if (current.mode === 'rotate') {
        const angle = Math.atan2(
          world.y - current.center.y,
          world.x - current.center.x,
        )
        let delta = angle - current.startAngle
        while (delta > Math.PI) delta -= Math.PI * 2
        while (delta < -Math.PI) delta += Math.PI * 2
        if (event.shiftKey) delta = snapRotation(delta)
        state.setPreview(
          rotateElements(current.base, current.center, delta),
          current.base.map((element) => element.id),
        )
        return
      }

      if (current.mode === 'erase') eraseAt(world, current)
    }

    function pointerUp(event: PointerEvent) {
      const current = interaction.current
      if (!current || captured.current !== event.pointerId) return
      interaction.current = null
      release()
      const world = worldPoint(event)
      const state = store.getState()

      if (current.mode === 'draw') {
        state.setDraft(null)
        if (state.tool === 'freehand') {
          const tolerance = Math.max(0.5, 0.75 / state.viewport.scale)
          const normalized = normalizePoints(
            simplifyPoints(current.points, tolerance),
          )
          if (
            normalized.points.length >= 2 &&
            Math.hypot(normalized.width, normalized.height) >= MIN_DRAW
          ) {
            const element = createElement({
              type: 'freehand',
              box: normalized,
              points: normalized.points,
              style: state.defaults,
            })
            element.order = document.getNextOrder()
            document.createElement(element)
            store.getState().setSelection([element.id])
          }
          return
        }
        const element = draftToElement({
          id: crypto.randomUUID(),
          tool: state.tool as ElementType,
          start: current.start,
          current: world,
          points: current.points,
          constrained: event.shiftKey,
          style: state.defaults,
        })
        if (!element) return
        const tooSmall =
          element.type === 'line' || element.type === 'arrow'
            ? Math.hypot(element.width, element.height) < MIN_DRAW
            : element.width < MIN_DRAW || element.height < MIN_DRAW
        if (tooSmall) return
        element.order = document.getNextOrder()
        document.createElement(element)
        store.getState().setSelection([element.id])
        store.getState().setTool('select')
        return
      }

      if (current.mode === 'marquee') {
        const box = normalizeBox(current.start, world)
        state.setMarquee(null)
        if (box.width < 1 && box.height < 1) {
          if (!event.shiftKey) state.clearSelection()
          return
        }
        const hits = document
          .getSnapshot()
          .filter((element) => boundsIntersect(box, elementAABB(element)))
          .map((element) => element.id)
        state.setSelection([...current.base, ...hits])
        return
      }

      if (
        current.mode === 'move' ||
        current.mode === 'resize' ||
        current.mode === 'rotate'
      ) {
        const preview = state.preview
        state.setPreview(null, [])
        if (!preview) return
        const baseById = new Map(
          current.base.map((element) => [element.id, element]),
        )
        const changed = preview.filter(
          (element) => !sameGeometry(element, baseById.get(element.id)),
        )
        if (changed.length === 0) return
        document.updateElements(
          changed.map((element) => ({
            id: element.id,
            patch: geometryPatch(element),
          })),
        )
        return
      }

      if (current.mode === 'erase') {
        const ids = [...current.erased]
        state.setErasingIds([])
        if (ids.length > 0) document.deleteElements(ids)
      }
    }

    function pointerCancel(event: PointerEvent) {
      if (captured.current !== event.pointerId) return
      cancel()
    }

    function doubleClick(event: MouseEvent) {
      const state = store.getState()
      if (state.spaceHeld || state.editingId) return
      const hit = topmostElementAt(
        document.getSnapshot(),
        worldPoint(event),
        tolerance(),
      )
      if (hit && isTextual(hit)) openTextEditor(hit)
    }

    host.addEventListener('pointerdown', pointerDown)
    host.addEventListener('pointermove', pointerMove)
    host.addEventListener('pointerup', pointerUp)
    host.addEventListener('pointercancel', pointerCancel)
    host.addEventListener('dblclick', doubleClick)
    return () => {
      cancel()
      host.removeEventListener('pointerdown', pointerDown)
      host.removeEventListener('pointermove', pointerMove)
      host.removeEventListener('pointerup', pointerUp)
      host.removeEventListener('pointercancel', pointerCancel)
      host.removeEventListener('dblclick', doubleClick)
    }
  }, [cancel, document, readOnly, ref, store])

  return { cancel }
}
