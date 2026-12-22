import {
  DEFAULT_STYLE,
  isLinear,
  type CanvasElement,
  type ElementPatch,
  type ElementStyle,
  type ElementType,
} from './element-model'
import { constrainEnd, normalizeBox } from './element-geometry'
import { normalizePoints } from './simplify'
import type { Bounds, Point } from './viewport-math'

export function sortElements(
  elements: readonly CanvasElement[],
): CanvasElement[] {
  return [...elements].sort(
    (a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id === b.id ? 0 : 1),
  )
}

export function createElement({
  id = crypto.randomUUID(),
  type,
  box,
  style = DEFAULT_STYLE,
  points = [],
  text = '',
}: {
  id?: string
  type: ElementType
  box: Bounds
  style?: ElementStyle
  points?: Point[]
  text?: string
}): CanvasElement {
  const base = {
    id,
    x: box.x,
    y: box.y,
    width: Math.max(0, box.width),
    height: Math.max(0, box.height),
    rotation: 0,
    order: 0,
    groupId: null,
    style: { ...style },
  }
  switch (type) {
    case 'text':
      return { ...base, type, text }
    case 'sticky':
      return { ...base, type, text }
    case 'line':
    case 'arrow':
    case 'freehand':
      return { ...base, type, points }
    default:
      return { ...base, type }
  }
}

export function draftToElement({
  tool,
  start,
  current,
  points,
  constrained,
  style,
  id = 'draft-preview',
}: {
  tool: ElementType
  start: Point
  current: Point
  points: Point[]
  constrained: boolean
  style: ElementStyle
  id?: string
}): CanvasElement | null {
  if (tool === 'freehand') {
    if (points.length < 2) return null
    const normalized = normalizePoints(points)
    return createElement({
      id,
      type: 'freehand',
      box: normalized,
      style,
      points: normalized.points,
    })
  }
  if (tool === 'line' || tool === 'arrow') {
    const end = constrained ? constrainEnd(start, current) : current
    const box = normalizeBox(start, end)
    return createElement({
      id,
      type: tool,
      box,
      style,
      points: [
        { x: start.x - box.x, y: start.y - box.y },
        { x: end.x - box.x, y: end.y - box.y },
      ],
    })
  }
  if (tool === 'rectangle' || tool === 'ellipse' || tool === 'diamond') {
    return createElement({
      id,
      type: tool,
      box: normalizeBox(start, current, constrained),
      style,
    })
  }
  return null
}

export function geometryPatch(element: CanvasElement): ElementPatch {
  const patch: ElementPatch = {
    x: element.x,
    y: element.y,
    width: element.width,
    height: element.height,
    rotation: element.rotation,
  }
  if (isLinear(element)) patch.points = element.points
  return patch
}

function orderedEntries(
  ordered: readonly CanvasElement[],
): { id: string; order: number }[] {
  return ordered.map((element, index) => ({
    id: element.id,
    order: (index + 1) * 10,
  }))
}

export function reindexOrders(
  elements: readonly CanvasElement[],
): { id: string; order: number }[] {
  return orderedEntries(sortElements(elements))
}

export function bringForward(
  elements: readonly CanvasElement[],
  selectedIds: ReadonlySet<string>,
): { id: string; order: number }[] | null {
  const list = sortElements(elements)
  const selected = list.map((element) => selectedIds.has(element.id))
  let changed = false
  for (let index = list.length - 2; index >= 0; index -= 1) {
    if (selected[index] && !selected[index + 1]) {
      ;[list[index], list[index + 1]] = [list[index + 1]!, list[index]!]
      ;[selected[index], selected[index + 1]] = [
        selected[index + 1]!,
        selected[index]!,
      ]
      changed = true
    }
  }
  return changed ? orderedEntries(list) : null
}

export function sendBackward(
  elements: readonly CanvasElement[],
  selectedIds: ReadonlySet<string>,
): { id: string; order: number }[] | null {
  const list = sortElements(elements)
  const selected = list.map((element) => selectedIds.has(element.id))
  let changed = false
  for (let index = 1; index < list.length; index += 1) {
    if (selected[index] && !selected[index - 1]) {
      ;[list[index], list[index - 1]] = [list[index - 1]!, list[index]!]
      ;[selected[index], selected[index - 1]] = [
        selected[index - 1]!,
        selected[index]!,
      ]
      changed = true
    }
  }
  return changed ? orderedEntries(list) : null
}

export function groupedIds(
  elements: readonly CanvasElement[],
  element: CanvasElement,
): string[] {
  if (!element.groupId) return [element.id]
  return elements
    .filter((candidate) => candidate.groupId === element.groupId)
    .map((candidate) => candidate.id)
}

export function setGroup(
  elements: readonly CanvasElement[],
  selectedIds: ReadonlySet<string>,
  groupId: string | null,
): { id: string; groupId: string | null }[] {
  if (groupId !== null) {
    return elements
      .filter((element) => selectedIds.has(element.id))
      .map((element) => ({ id: element.id, groupId }))
  }
  const groups = new Set(
    elements
      .filter((element) => selectedIds.has(element.id) && element.groupId)
      .map((element) => element.groupId!),
  )
  return elements
    .filter((element) => element.groupId && groups.has(element.groupId))
    .map((element) => ({ id: element.id, groupId: null }))
}

let clipboard: CanvasElement[] | null = null

export function copyToClipboard(elements: readonly CanvasElement[]) {
  clipboard = elements.map((element) => structuredClone(element))
}

export function clipboardElements() {
  return clipboard
}

export function pastedElements(
  source: readonly CanvasElement[],
  offset = 24,
): CanvasElement[] {
  const groupMap = new Map<string, string>()
  return source.map((element) => {
    let groupId: string | null = null
    if (element.groupId) {
      if (!groupMap.has(element.groupId))
        groupMap.set(element.groupId, crypto.randomUUID())
      groupId = groupMap.get(element.groupId)!
    }
    return {
      ...structuredClone(element),
      id: crypto.randomUUID(),
      x: element.x + offset,
      y: element.y + offset,
      groupId,
    }
  })
}
