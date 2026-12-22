import { describe, expect, it } from 'vitest'
import { normalizePoints, pointsBounds, simplifyPoints } from './simplify'

describe('freehand simplification', () => {
  it('removes collinear and near-collinear points while keeping endpoints', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 10, y: 0.2 },
      { x: 20, y: -0.1 },
      { x: 30, y: 0 },
    ]
    expect(simplifyPoints(points, 1)).toEqual([
      { x: 0, y: 0 },
      { x: 30, y: 0 },
    ])
  })

  it('keeps corners that exceed the tolerance', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 50, y: 40 },
      { x: 100, y: 0 },
    ]
    expect(simplifyPoints(points, 1)).toHaveLength(3)
  })

  it('handles short strokes and normalizes the origin', () => {
    expect(simplifyPoints([{ x: 4, y: 4 }], 1)).toEqual([{ x: 4, y: 4 }])
    const normalized = normalizePoints([
      { x: 10, y: 20 },
      { x: 30, y: 60 },
    ])
    expect(normalized).toMatchObject({
      x: 10,
      y: 20,
      width: 20,
      height: 40,
      points: [
        { x: 0, y: 0 },
        { x: 20, y: 40 },
      ],
    })
    expect(pointsBounds([])).toEqual({ x: 0, y: 0, width: 0, height: 0 })
  })
})
