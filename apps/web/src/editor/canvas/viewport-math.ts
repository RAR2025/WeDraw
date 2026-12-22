export const MIN_ZOOM = 0.1
export const MAX_ZOOM = 5

export interface Point {
  x: number
  y: number
}

export interface Size {
  width: number
  height: number
}

/** Translation in CSS pixels. Element coordinates remain in world units. */
export interface Viewport extends Point {
  scale: number
}

export type Bounds = Point & Size

export function clampZoom(scale: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, scale))
}

export function screenToWorld(screen: Point, viewport: Viewport): Point {
  return {
    x: (screen.x - viewport.x) / viewport.scale,
    y: (screen.y - viewport.y) / viewport.scale,
  }
}

export function worldToScreen(world: Point, viewport: Viewport): Point {
  return {
    x: world.x * viewport.scale + viewport.x,
    y: world.y * viewport.scale + viewport.y,
  }
}

export function viewportCenter(size: Size): Point {
  return { x: size.width / 2, y: size.height / 2 }
}

export function resetViewport(size: Size): Viewport {
  return { ...viewportCenter(size), scale: 1 }
}

export function panViewport(viewport: Viewport, delta: Point): Viewport {
  return {
    x: viewport.x + delta.x,
    y: viewport.y + delta.y,
    scale: viewport.scale,
  }
}

export function zoomViewport(
  viewport: Viewport,
  requestedScale: number,
  anchor: Point,
  destination = anchor,
): Viewport {
  const world = screenToWorld(anchor, viewport)
  const scale = clampZoom(requestedScale)
  return {
    x: destination.x - world.x * scale,
    y: destination.y - world.y * scale,
    scale,
  }
}

export function resizeViewport(
  viewport: Viewport,
  before: Size,
  after: Size,
): Viewport {
  return zoomViewport(
    viewport,
    viewport.scale,
    viewportCenter(before),
    viewportCenter(after),
  )
}

export function fitViewport(bounds: Bounds, size: Size): Viewport {
  const padding = Math.min(48, Math.min(size.width, size.height) * 0.1)
  const scale = clampZoom(
    Math.min(
      (size.width - 2 * padding) / bounds.width,
      (size.height - 2 * padding) / bounds.height,
    ),
  )
  const center = viewportCenter(size)
  return {
    x: center.x - (bounds.x + bounds.width / 2) * scale,
    y: center.y - (bounds.y + bounds.height / 2) * scale,
    scale,
  }
}
