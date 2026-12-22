import type { Point } from './viewport-math'

function squaredSegmentDistance(
  point: Point,
  start: Point,
  end: Point,
): number {
  let x = start.x
  let y = start.y
  let dx = end.x - x
  let dy = end.y - y
  if (dx !== 0 || dy !== 0) {
    const t = ((point.x - x) * dx + (point.y - y) * dy) / (dx * dx + dy * dy)
    if (t > 1) {
      x = end.x
      y = end.y
    } else if (t > 0) {
      x += dx * t
      y += dy * t
    }
  }
  dx = point.x - x
  dy = point.y - y
  return dx * dx + dy * dy
}

export function simplifyPoints(
  points: readonly Point[],
  tolerance = 1,
): Point[] {
  if (points.length <= 2) return points.map((point) => ({ ...point }))
  const squaredTolerance = tolerance * tolerance
  const keep = new Uint8Array(points.length)
  keep[0] = 1
  keep[points.length - 1] = 1
  const stack: [number, number][] = [[0, points.length - 1]]

  while (stack.length > 0) {
    const [first, last] = stack.pop()!
    let farthest = -1
    let maxDistance = squaredTolerance
    for (let index = first + 1; index < last; index += 1) {
      const distance = squaredSegmentDistance(
        points[index]!,
        points[first]!,
        points[last]!,
      )
      if (distance > maxDistance) {
        maxDistance = distance
        farthest = index
      }
    }
    if (farthest !== -1) {
      keep[farthest] = 1
      stack.push([first, farthest], [farthest, last])
    }
  }

  return points.filter((_, index) => keep[index] === 1).map((p) => ({ ...p }))
}

export function pointsBounds(points: readonly Point[]) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const point of points) {
    minX = Math.min(minX, point.x)
    minY = Math.min(minY, point.y)
    maxX = Math.max(maxX, point.x)
    maxY = Math.max(maxY, point.y)
  }
  if (!Number.isFinite(minX)) {
    return { x: 0, y: 0, width: 0, height: 0 }
  }
  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  }
}

export function normalizePoints(points: readonly Point[]) {
  const bounds = pointsBounds(points)
  return {
    ...bounds,
    points: points.map((point) => ({
      x: point.x - bounds.x,
      y: point.y - bounds.y,
    })),
  }
}
