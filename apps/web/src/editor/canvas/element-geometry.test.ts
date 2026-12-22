import { describe, expect, it } from 'vitest'
import { createElement } from './element-ops'
import {
  constrainEnd,
  elementAABB,
  elementsBounds,
  hitTestElement,
  normalizeBox,
  resizeElement,
  rotateElements,
  scaleElements,
  toLocalPoint,
} from './element-geometry'

const box = { x: 100, y: 100, width: 200, height: 100 }

describe('element geometry', () => {
  it('normalizes negative drawing directions', () => {
    expect(normalizeBox({ x: 300, y: 250 }, { x: 100, y: 150 })).toEqual({
      x: 100,
      y: 150,
      width: 200,
      height: 100,
    })
  })

  it('constrains box drawing to a square with shift', () => {
    const square = normalizeBox({ x: 100, y: 100 }, { x: 40, y: 180 }, true)
    expect(square).toEqual({ x: 20, y: 100, width: 80, height: 80 })
  })

  it('snaps line endpoints to 15 degree increments with shift', () => {
    const end = constrainEnd({ x: 0, y: 0 }, { x: 100, y: 7 })
    expect(end.y).toBeCloseTo(0)
    expect(end.x).toBeCloseTo(Math.hypot(100, 7))
    const diagonal = constrainEnd({ x: 0, y: 0 }, { x: 90, y: 88 })
    expect(Math.atan2(diagonal.y, diagonal.x)).toBeCloseTo(Math.PI / 4)
  })

  it('converts world points into rotated element space', () => {
    const element = {
      ...createElement({ type: 'rectangle', box }),
      rotation: Math.PI / 2,
    }
    const center = { x: 200, y: 150 }
    expect(toLocalPoint(center, element)).toEqual({ x: 100, y: 50 })
    const world = { x: 200, y: 250 }
    const local = toLocalPoint(world, element)
    expect(local.x).toBeCloseTo(200)
    expect(local.y).toBeCloseTo(50)
  })

  it('hit-tests rotated shapes and strokes', () => {
    const rectangle = {
      ...createElement({ type: 'rectangle', box }),
      rotation: Math.PI / 4,
    }
    expect(hitTestElement(rectangle, { x: 200, y: 150 }, 2)).toBe(true)
    expect(hitTestElement(rectangle, { x: 200, y: 400 }, 2)).toBe(false)
    const ellipse = createElement({ type: 'ellipse', box })
    expect(hitTestElement(ellipse, { x: 110, y: 110 }, 0)).toBe(false)
    expect(hitTestElement(ellipse, { x: 200, y: 150 }, 0)).toBe(true)
    const line = createElement({
      type: 'line',
      box: { x: 0, y: 0, width: 100, height: 100 },
      points: [
        { x: 0, y: 0 },
        { x: 100, y: 100 },
      ],
    })
    expect(hitTestElement(line, { x: 50, y: 51 }, 2)).toBe(true)
    expect(hitTestElement(line, { x: 50, y: 90 }, 2)).toBe(false)
  })

  it('computes rotated bounds for selection and fitting', () => {
    const rectangle = {
      ...createElement({ type: 'rectangle', box }),
      rotation: Math.PI / 2,
    }
    const bounds = elementAABB(rectangle)
    expect(bounds.x).toBeCloseTo(150)
    expect(bounds.y).toBeCloseTo(50)
    expect(bounds.width).toBeCloseTo(100)
    expect(bounds.height).toBeCloseTo(200)
    const combined = elementsBounds([
      rectangle,
      createElement({
        type: 'rectangle',
        box: { x: 0, y: 0, width: 10, height: 10 },
      }),
    ])
    expect(combined).toMatchObject({ x: 0, y: 0 })
  })

  it('resizes from a handle while pinning the opposite corner', () => {
    const element = createElement({ type: 'rectangle', box })
    const resized = resizeElement(element, 'se', { x: 400, y: 260 })
    expect(resized).toMatchObject({ x: 100, y: 100, width: 300, height: 160 })
    const fromTopLeft = resizeElement(element, 'nw', { x: 150, y: 140 })
    expect(fromTopLeft).toMatchObject({
      x: 150,
      y: 140,
      width: 150,
      height: 60,
    })
  })

  it('resizes rotated elements in their local frame', () => {
    const element = {
      ...createElement({ type: 'rectangle', box }),
      rotation: Math.PI / 2,
    }
    const resized = resizeElement(element, 'se', { x: 150, y: 300 })
    expect(resized.width).toBeGreaterThan(element.width)
    expect(resized.height).toBeCloseTo(element.height)
    expect(resized.rotation).toBe(element.rotation)
  })

  it('scales and rotates grouped elements around a shared point', () => {
    const first = createElement({
      type: 'rectangle',
      box: { x: 0, y: 0, width: 100, height: 100 },
    })
    const second = createElement({
      type: 'rectangle',
      box: { x: 100, y: 0, width: 100, height: 100 },
    })
    const scaled = scaleElements([first, second], { x: 0, y: 0 }, 2, 2)
    expect(scaled[0]).toMatchObject({ x: 0, y: 0, width: 200, height: 200 })
    expect(scaled[1]).toMatchObject({ x: 200, y: 0, width: 200, height: 200 })
    const rotated = rotateElements([first], { x: 50, y: 50 }, Math.PI / 2)
    expect(rotated[0]?.rotation).toBeCloseTo(Math.PI / 2)
    expect(rotated[0]?.x).toBeCloseTo(0)
    expect(rotated[0]?.y).toBeCloseTo(0)
  })

  it('keeps linear points inside the resized box', () => {
    const line = createElement({
      type: 'line',
      box: { x: 0, y: 0, width: 100, height: 50 },
      points: [
        { x: 0, y: 0 },
        { x: 100, y: 50 },
      ],
    })
    const resized = resizeElement(line, 'se', { x: 200, y: 100 })
    expect(resized.width).toBe(200)
    expect(resized.height).toBe(100)
    if ('points' in resized) {
      expect(resized.points[1]).toEqual({ x: 200, y: 100 })
    }
  })
})
