import { describe, expect, it } from 'vitest'
import {
  fitViewport,
  panViewport,
  resetViewport,
  resizeViewport,
  screenToWorld,
  worldToScreen,
  zoomViewport,
} from './viewport-math'

describe('canvas viewport', () => {
  it('converts between screen and world coordinates with translation and scale', () => {
    const viewport = { x: -120, y: 48, scale: 2.5 }
    const world = { x: -24, y: 80 }
    const screen = { x: -180, y: 248 }
    expect(worldToScreen(world, viewport)).toEqual(screen)
    expect(screenToWorld(screen, viewport)).toEqual(world)
  })

  it('anchors zoom at the pointer even when zoom is clamped', () => {
    const viewport = { x: -90, y: 140, scale: 1 }
    const pointer = { x: 210, y: 240 }
    const anchor = screenToWorld(pointer, viewport)
    for (const [requested, expected] of [
      [10, 5],
      [0.01, 0.1],
    ] as const) {
      const zoomed = zoomViewport(viewport, requested, pointer)
      expect(zoomed.scale).toBe(expected)
      expect(worldToScreen(anchor, zoomed)).toEqual(pointer)
    }
  })

  it('preserves the point under a moving pinch midpoint', () => {
    const viewport = { x: 20, y: 30, scale: 2 }
    const start = { x: 120, y: 110 }
    const end = { x: 150, y: 160 }
    const zoomed = zoomViewport(viewport, 3, start, end)
    expect(worldToScreen(screenToWorld(start, viewport), zoomed)).toEqual(end)
  })

  it('pans in screen pixels and preserves the world point at the viewport center when resizing', () => {
    const before = { width: 800, height: 600 }
    const after = { width: 400, height: 800 }
    const panned = panViewport(resetViewport(before), { x: -120, y: 100 })
    expect(panned).toEqual({ x: 280, y: 400, scale: 1 })
    const resized = resizeViewport(panned, before, after)
    expect(screenToWorld({ x: 200, y: 400 }, resized)).toEqual({
      x: 120,
      y: -100,
    })
  })

  it('fits the content bounds with padding and centers the result', () => {
    const bounds = { x: -100, y: 60, width: 200, height: 100 }
    const viewport = fitViewport(bounds, { width: 400, height: 300 })
    expect(viewport.scale).toBe(1.7)
    expect(worldToScreen({ x: 0, y: 110 }, viewport)).toEqual({
      x: 200,
      y: 150,
    })
    expect(worldToScreen(bounds, viewport).x).toBe(30)
  })
})
