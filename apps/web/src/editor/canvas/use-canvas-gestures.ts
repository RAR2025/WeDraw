import { useEffect, type RefObject } from 'react'
import { panViewport, zoomViewport, type Point } from './viewport-math'
import type { ViewportStore } from './viewport-store'

type Contact = Point & { type: string }

function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function difference(a: Point, b: Point): Point {
  return { x: a.x - b.x, y: a.y - b.y }
}

export function useCanvasGestures(
  ref: RefObject<HTMLDivElement | null>,
  store: ViewportStore,
) {
  useEffect(() => {
    const target = ref.current
    if (!target) return
    const host = target
    const contacts = new Map<number, Contact>()
    let spaceHeld = false
    let lastWheelTime = -Infinity
    let wheelPans = false

    function localPoint(event: MouseEvent): Point {
      const rect = host.getBoundingClientRect()
      return { x: event.clientX - rect.left, y: event.clientY - rect.top }
    }

    function syncCursor() {
      host.dataset.gesture =
        contacts.size > 0 ? 'dragging' : spaceHeld ? 'space' : 'idle'
    }

    function pan(delta: Point) {
      const { viewport, setViewport } = store.getState()
      setViewport(panViewport(viewport, delta))
    }

    function wheel(event: WheelEvent) {
      event.preventDefault()
      const { size, viewport, setViewport } = store.getState()
      const unit =
        event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? size.height : 1
      const isPinch = event.ctrlKey || event.metaKey

      if (isPinch) {
        lastWheelTime = -Infinity
      } else {
        // Browsers do not identify the hardware. Keep a smooth-scroll decision
        // stable for a burst so trackpad momentum does not switch into zoom.
        if (event.timeStamp - lastWheelTime > 160 || event.shiftKey) {
          wheelPans =
            event.shiftKey ||
            (event.deltaMode === 0 &&
              (event.deltaX !== 0 ||
                (event.deltaY !== 0 && Math.abs(event.deltaY) < 40)))
        }
        lastWheelTime = event.timeStamp
      }

      if (!isPinch && wheelPans) {
        const horizontalWheel = event.shiftKey && event.deltaX === 0
        pan({
          x: -(horizontalWheel ? event.deltaY : event.deltaX) * unit,
          y: horizontalWheel ? 0 : -event.deltaY * unit,
        })
      } else if (event.deltaY) {
        const factor = Math.exp((-event.deltaY * unit) / 280)
        setViewport(
          zoomViewport(viewport, viewport.scale * factor, localPoint(event)),
        )
      }
    }

    function pointerDown(event: PointerEvent) {
      const first = contacts.values().next().value
      const touch = event.pointerType === 'touch'
      if (first && (!touch || first.type !== 'touch' || contacts.size === 2))
        return
      const panTool = store.getState().tool === 'pan'
      if (touch && !panTool && !spaceHeld) return
      const handGesture = event.button === 0 && (spaceHeld || panTool)
      if (!touch && event.button !== 1 && !handGesture) return

      event.preventDefault()
      if (!touch) host.focus({ preventScroll: true })
      contacts.set(event.pointerId, {
        ...localPoint(event),
        type: event.pointerType,
      })
      host.setPointerCapture(event.pointerId)
      syncCursor()
    }

    function pointerMove(event: PointerEvent) {
      const previous = contacts.get(event.pointerId)
      if (!previous) return
      const next = { ...localPoint(event), type: previous.type }
      const [a, b] = contacts.values()
      contacts.set(event.pointerId, next)
      const [nextA, nextB] = contacts.values()

      if (a && b && nextA && nextB) {
        const oldDistance = distance(a, b)
        const newDistance = distance(nextA, nextB)
        const start = midpoint(a, b)
        const end = midpoint(nextA, nextB)
        if (oldDistance < 1 || newDistance < 1) {
          pan(difference(end, start))
          return
        }

        const { viewport, setViewport } = store.getState()
        setViewport(
          zoomViewport(
            viewport,
            (viewport.scale * newDistance) / oldDistance,
            start,
            end,
          ),
        )
        return
      }

      pan(difference(next, previous))
    }

    function release(event: PointerEvent) {
      if (contacts.delete(event.pointerId)) syncCursor()
    }

    function pointerUp(event: PointerEvent) {
      pointerMove(event)
      release(event)
    }

    function cancel() {
      const pointers = Array.from(contacts.keys())
      contacts.clear()
      for (const id of pointers) {
        if (host.hasPointerCapture(id)) host.releasePointerCapture(id)
      }
      spaceHeld = false
      store.getState().setSpaceHeld(false)
      syncCursor()
    }

    function keyDown(event: KeyboardEvent) {
      if (event.defaultPrevented) return
      if (event.code === 'Escape' && contacts.size) cancel()

      if (event.code === 'Space') {
        const target = event.target
        if (
          target instanceof Element &&
          target.closest('button,input,textarea,select,a,[contenteditable]')
        )
          return
        if (!host.matches(':hover') && document.activeElement !== host) return
        event.preventDefault()
        spaceHeld = true
        store.getState().setSpaceHeld(true)
        syncCursor()
        return
      }

      if (
        event.target !== host ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        (store.getState().selectedIds.length > 0 && !spaceHeld)
      )
        return
      const step = event.shiftKey ? 120 : 40
      const horizontal =
        Number(event.key === 'ArrowRight') - Number(event.key === 'ArrowLeft')
      const vertical =
        Number(event.key === 'ArrowDown') - Number(event.key === 'ArrowUp')
      if (horizontal || vertical) {
        event.preventDefault()
        pan({ x: horizontal * step, y: vertical * step })
      }
    }

    function keyUp(event: KeyboardEvent) {
      if (event.code === 'Space' && spaceHeld) {
        spaceHeld = false
        store.getState().setSpaceHeld(false)
        syncCursor()
      }
    }

    function auxClick(event: MouseEvent) {
      if (event.button === 1) event.preventDefault()
    }

    host.addEventListener('wheel', wheel, { passive: false })
    host.addEventListener('pointerdown', pointerDown)
    host.addEventListener('pointermove', pointerMove)
    host.addEventListener('pointerup', pointerUp)
    host.addEventListener('pointercancel', release)
    host.addEventListener('lostpointercapture', release)
    host.addEventListener('auxclick', auxClick)
    window.addEventListener('keydown', keyDown)
    window.addEventListener('keyup', keyUp)
    window.addEventListener('blur', cancel)
    return () => {
      cancel()
      host.removeEventListener('wheel', wheel)
      host.removeEventListener('pointerdown', pointerDown)
      host.removeEventListener('pointermove', pointerMove)
      host.removeEventListener('pointerup', pointerUp)
      host.removeEventListener('pointercancel', release)
      host.removeEventListener('lostpointercapture', release)
      host.removeEventListener('auxclick', auxClick)
      window.removeEventListener('keydown', keyDown)
      window.removeEventListener('keyup', keyUp)
      window.removeEventListener('blur', cancel)
    }
  }, [ref, store])
}
