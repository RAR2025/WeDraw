import {
  MIN_ELEMENT_SIZE,
  isLinear,
  type CanvasElement,
  type ElementGeometry,
} from './element-model'
import type { Bounds, Point } from './viewport-math'

export const EPSILON = 0.001

export type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'

export const RESIZE_HANDLES: ResizeHandle[] = [
  'nw',
  'n',
  'ne',
  'e',
  'se',
  's',
  'sw',
  'w',
]

export function rotatePoint(
  point: Point,
  center: Point,
  radians: number,
): Point {
  if (!radians) return point
  const cos = Math.cos(radians)
  const sin = Math.sin(radians)
  const dx = point.x - center.x
  const dy = point.y - center.y
  return {
    x: center.x + dx * cos - dy * sin,
    y: center.y + dx * sin + dy * cos,
  }
}

export function normalizeBox(start: Point, end: Point, square = false): Bounds {
  let dx = end.x - start.x
  let dy = end.y - start.y
  if (square) {
    const size = Math.max(Math.abs(dx), Math.abs(dy))
    dx = (dx < 0 ? -1 : 1) * size
    dy = (dy < 0 ? -1 : 1) * size
  }
  return {
    x: Math.min(start.x, start.x + dx),
    y: Math.min(start.y, start.y + dy),
    width: Math.abs(dx),
    height: Math.abs(dy),
  }
}

export function constrainEnd(
  start: Point,
  end: Point,
  stepDegrees = 15,
): Point {
  const dx = end.x - start.x
  const dy = end.y - start.y
  const length = Math.hypot(dx, dy)
  if (length < EPSILON) return end
  const step = (stepDegrees * Math.PI) / 180
  const snapped = Math.round(Math.atan2(dy, dx) / step) * step
  return {
    x: start.x + Math.cos(snapped) * length,
    y: start.y + Math.sin(snapped) * length,
  }
}

export function elementCenter(element: ElementGeometry): Point {
  return {
    x: element.x + element.width / 2,
    y: element.y + element.height / 2,
  }
}

export function elementCorners(element: ElementGeometry): Point[] {
  const center = elementCenter(element)
  const { x, y, width, height, rotation } = element
  return [
    { x, y },
    { x: x + width, y },
    { x: x + width, y: y + height },
    { x, y: y + height },
  ].map((point) => rotatePoint(point, center, rotation))
}

export function elementAABB(element: ElementGeometry): Bounds {
  const corners = elementCorners(element)
  const xs = corners.map((point) => point.x)
  const ys = corners.map((point) => point.y)
  const left = Math.min(...xs)
  const top = Math.min(...ys)
  return {
    x: left,
    y: top,
    width: Math.max(...xs) - left,
    height: Math.max(...ys) - top,
  }
}

export function elementsBounds(
  elements: readonly ElementGeometry[],
): Bounds | null {
  if (elements.length === 0) return null
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  for (const element of elements) {
    const box = elementAABB(element)
    left = Math.min(left, box.x)
    top = Math.min(top, box.y)
    right = Math.max(right, box.x + box.width)
    bottom = Math.max(bottom, box.y + box.height)
  }
  return { x: left, y: top, width: right - left, height: bottom - top }
}

export function boundsIntersect(a: Bounds, b: Bounds): boolean {
  return (
    a.x <= b.x + b.width &&
    b.x <= a.x + a.width &&
    a.y <= b.y + b.height &&
    b.y <= a.y + a.height
  )
}

export function toLocalPoint(point: Point, element: ElementGeometry): Point {
  const center = elementCenter(element)
  const rotated = rotatePoint(point, center, -element.rotation)
  return { x: rotated.x - element.x, y: rotated.y - element.y }
}

export function distanceToSegment(point: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lengthSquared = dx * dx + dy * dy
  if (lengthSquared < EPSILON) return Math.hypot(point.x - a.x, point.y - a.y)
  const t = Math.max(
    0,
    Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared),
  )
  return Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy))
}

export function pointInPolygon(point: Point, polygon: Point[]): boolean {
  let inside = false
  for (
    let index = 0, previous = polygon.length - 1;
    index < polygon.length;
    previous = index++
  ) {
    const a = polygon[index]!
    const b = polygon[previous]!
    if (
      a.y > point.y !== b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
    ) {
      inside = !inside
    }
  }
  return inside
}

export function hitTestElement(
  element: CanvasElement,
  worldPoint: Point,
  tolerance: number,
): boolean {
  const point = toLocalPoint(worldPoint, element)
  const { width, height, style } = element
  const slack = tolerance + style.strokeWidth / 2

  if (isLinear(element)) {
    if (element.points.length === 0) {
      return (
        point.x >= -slack &&
        point.x <= width + slack &&
        point.y >= -slack &&
        point.y <= height + slack
      )
    }
    if (element.points.length === 1) {
      const only = element.points[0]!
      return Math.hypot(point.x - only.x, point.y - only.y) <= slack
    }
    for (let index = 1; index < element.points.length; index += 1) {
      if (
        distanceToSegment(
          point,
          element.points[index - 1]!,
          element.points[index]!,
        ) <= slack
      ) {
        return true
      }
    }
    return false
  }

  if (element.type === 'ellipse') {
    const radiusX = width / 2 + slack
    const radiusY = height / 2 + slack
    if (radiusX <= 0 || radiusY <= 0) return false
    const dx = (point.x - width / 2) / radiusX
    const dy = (point.y - height / 2) / radiusY
    return dx * dx + dy * dy <= 1
  }

  if (element.type === 'diamond') {
    const diamond = [
      { x: width / 2, y: 0 },
      { x: width, y: height / 2 },
      { x: width / 2, y: height },
      { x: 0, y: height / 2 },
    ]
    if (pointInPolygon(point, diamond)) return true
    return diamond.some((corner, index) => {
      const next = diamond[(index + 1) % diamond.length]!
      return distanceToSegment(point, corner, next) <= slack
    })
  }

  return (
    point.x >= -slack &&
    point.x <= width + slack &&
    point.y >= -slack &&
    point.y <= height + slack
  )
}

export function topmostElementAt(
  elements: readonly CanvasElement[],
  point: Point,
  tolerance: number,
): CanvasElement | null {
  for (let index = elements.length - 1; index >= 0; index -= 1) {
    const element = elements[index]!
    if (hitTestElement(element, point, tolerance)) return element
  }
  return null
}

export interface ResizeOptions {
  minSize?: number
  keepAspect?: boolean
}

export function resizeElement(
  element: CanvasElement,
  handle: ResizeHandle,
  pointer: Point,
  { minSize = MIN_ELEMENT_SIZE, keepAspect = false }: ResizeOptions = {},
): CanvasElement {
  const { width: oldWidth, height: oldHeight, rotation } = element
  const oldCenter = elementCenter(element)
  const local = toLocalPoint(pointer, element)

  const left = handle.includes('w')
  const right = handle.includes('e')
  const top = handle.includes('n')
  const bottom = handle.includes('s')

  let width = oldWidth
  let height = oldHeight
  if (right) width = Math.max(minSize, local.x)
  if (left) width = Math.max(minSize, oldWidth - local.x)
  if (bottom) height = Math.max(minSize, local.y)
  if (top) height = Math.max(minSize, oldHeight - local.y)

  if (keepAspect && oldWidth > EPSILON && oldHeight > EPSILON) {
    if (left || right) {
      height = Math.max(minSize, (width * oldHeight) / oldWidth)
    } else {
      width = Math.max(minSize, (height * oldWidth) / oldHeight)
    }
  }

  const originX = left ? oldWidth - width : 0
  const originY = top ? oldHeight - height : 0
  const oldAnchor = {
    x: left ? oldWidth : right ? 0 : oldWidth / 2,
    y: top ? oldHeight : bottom ? 0 : oldHeight / 2,
  }
  const newAnchor = {
    x: left ? width : right ? 0 : width / 2,
    y: top ? height : bottom ? 0 : height / 2,
  }
  const oldCenterLocal = { x: oldWidth / 2, y: oldHeight / 2 }
  const anchorOffset = rotatePoint(
    {
      x: oldAnchor.x - oldCenterLocal.x,
      y: oldAnchor.y - oldCenterLocal.y,
    },
    { x: 0, y: 0 },
    rotation,
  )
  const anchorWorld = {
    x: oldCenter.x + anchorOffset.x,
    y: oldCenter.y + anchorOffset.y,
  }
  const newCenterOffset = rotatePoint(
    { x: newAnchor.x - width / 2, y: newAnchor.y - height / 2 },
    { x: 0, y: 0 },
    rotation,
  )
  const newCenter = {
    x: anchorWorld.x - newCenterOffset.x,
    y: anchorWorld.y - newCenterOffset.y,
  }

  const geometry: ElementGeometry = {
    x: newCenter.x - width / 2,
    y: newCenter.y - height / 2,
    width,
    height,
    rotation,
  }

  if (isLinear(element)) {
    const scaleX = oldWidth > EPSILON ? width / oldWidth : 1
    const scaleY = oldHeight > EPSILON ? height / oldHeight : 1
    return {
      ...element,
      ...geometry,
      points: element.points.map((point) => ({
        x: oldAnchor.x + (point.x - oldAnchor.x) * scaleX - originX,
        y: oldAnchor.y + (point.y - oldAnchor.y) * scaleY - originY,
      })),
    }
  }

  return { ...element, ...geometry }
}

export function snapRotation(rotation: number, stepDegrees = 15): number {
  const step = (stepDegrees * Math.PI) / 180
  return Math.round(rotation / step) * step
}

export function moveElements(
  elements: readonly CanvasElement[],
  delta: Point,
): CanvasElement[] {
  return elements.map((element) => ({
    ...element,
    x: element.x + delta.x,
    y: element.y + delta.y,
  }))
}

export function scaleElements(
  elements: readonly CanvasElement[],
  anchor: Point,
  scaleX: number,
  scaleY: number,
): CanvasElement[] {
  return elements.map((element) => {
    const center = elementCenter(element)
    const width = Math.max(MIN_ELEMENT_SIZE, element.width * scaleX)
    const height = Math.max(MIN_ELEMENT_SIZE, element.height * scaleY)
    const nextCenter = {
      x: anchor.x + (center.x - anchor.x) * scaleX,
      y: anchor.y + (center.y - anchor.y) * scaleY,
    }
    const base = {
      ...element,
      x: nextCenter.x - width / 2,
      y: nextCenter.y - height / 2,
      width,
      height,
    }
    if (!isLinear(element)) return base
    return {
      ...base,
      points: element.points.map((point) => ({
        x: point.x * scaleX,
        y: point.y * scaleY,
      })),
    }
  })
}

export function rotateElements(
  elements: readonly CanvasElement[],
  center: Point,
  delta: number,
  snap = false,
): CanvasElement[] {
  return elements.map((element) => {
    const oldCenter = elementCenter(element)
    const nextCenter = rotatePoint(oldCenter, center, delta)
    const rotation = snap
      ? snapRotation(element.rotation + delta)
      : element.rotation + delta
    return {
      ...element,
      x: nextCenter.x - element.width / 2,
      y: nextCenter.y - element.height / 2,
      rotation,
    }
  })
}

export function handlePoint(
  element: ElementGeometry,
  handle: ResizeHandle,
): Point {
  const { width, height } = element
  const local = {
    x: handle.includes('w') ? 0 : handle.includes('e') ? width : width / 2,
    y: handle.includes('n') ? 0 : handle.includes('s') ? height : height / 2,
  }
  return rotatePoint(
    local,
    { x: width / 2, y: height / 2 },
    element.rotation,
  ) as Point
}

export function handleWorldPoint(
  element: ElementGeometry,
  handle: ResizeHandle,
): Point {
  const local = handlePoint(element, handle)
  return { x: local.x + element.x, y: local.y + element.y }
}

export function rotationHandleWorldPoint(
  element: ElementGeometry,
  offset: number,
): Point {
  const rotated = rotatePoint(
    { x: element.width / 2, y: -offset },
    { x: element.width / 2, y: element.height / 2 },
    element.rotation,
  )
  return { x: rotated.x + element.x, y: rotated.y + element.y }
}
