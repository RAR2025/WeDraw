import * as Y from 'yjs'
import {
  DEFAULT_STYLE,
  type CanvasElement,
  type ElementPatch,
  type ElementStyle,
  type ElementType,
  type TextAlign,
} from './element-model'
import { elementAABB } from './element-geometry'
import { sortElements } from './element-ops'
import type { Bounds, Point } from './viewport-math'

export const LOCAL_ORIGIN = 'wedraw:local'

const ELEMENTS_KEY = 'elements'
const STYLE_KEY = 'style'
const TEXT_KEY = 'text'
const POINTS_KEY = 'points'

const ELEMENT_TYPES: ReadonlySet<string> = new Set<ElementType>([
  'rectangle',
  'ellipse',
  'diamond',
  'line',
  'arrow',
  'freehand',
  'text',
  'sticky',
])

const SCALAR_KEYS = ['x', 'y', 'width', 'height', 'rotation', 'order'] as const

type Listener = () => void

export type { ElementPatch }

export interface HistorySnapshot {
  canUndo: boolean
  canRedo: boolean
}

function finiteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function readStyle(source: Y.Map<unknown>): ElementStyle {
  const fill = source.get('fill')
  const stroke = source.get('stroke')
  const strokeWidth = source.get('strokeWidth')
  const opacity = source.get('opacity')
  const fontSize = source.get('fontSize')
  const fontFamily = source.get('fontFamily')
  const textAlign = source.get('textAlign')
  return {
    fill: typeof fill === 'string' ? fill : DEFAULT_STYLE.fill,
    stroke: typeof stroke === 'string' ? stroke : DEFAULT_STYLE.stroke,
    strokeWidth: finiteNumber(strokeWidth)
      ? Math.max(0, strokeWidth)
      : DEFAULT_STYLE.strokeWidth,
    opacity: finiteNumber(opacity)
      ? Math.min(1, Math.max(0, opacity))
      : DEFAULT_STYLE.opacity,
    fontSize: finiteNumber(fontSize)
      ? Math.max(4, fontSize)
      : DEFAULT_STYLE.fontSize,
    fontFamily:
      typeof fontFamily === 'string' ? fontFamily : DEFAULT_STYLE.fontFamily,
    bold: source.get('bold') === true,
    italic: source.get('italic') === true,
    underline: source.get('underline') === true,
    highlight: source.get('highlight') === true,
    textAlign:
      textAlign === 'center' || textAlign === 'right'
        ? (textAlign as TextAlign)
        : 'left',
  }
}

function readPoints(source: unknown): Point[] | null {
  if (!(source instanceof Y.Array)) return null
  const points: Point[] = []
  for (const item of source.toArray()) {
    if (!(item instanceof Y.Map)) return null
    const x = item.get('x')
    const y = item.get('y')
    if (!finiteNumber(x) || !finiteNumber(y)) return null
    points.push({ x, y })
  }
  return points
}

function readElement(id: string, record: Y.Map<unknown>): CanvasElement | null {
  const type = record.get('type')
  if (typeof type !== 'string' || !ELEMENT_TYPES.has(type)) return null
  const x = record.get('x')
  const y = record.get('y')
  const width = record.get('width')
  const height = record.get('height')
  const rotation = record.get('rotation')
  const order = record.get('order')
  if (
    !finiteNumber(x) ||
    !finiteNumber(y) ||
    !finiteNumber(width) ||
    !finiteNumber(height) ||
    !finiteNumber(rotation) ||
    !finiteNumber(order) ||
    width < 0 ||
    height < 0
  ) {
    return null
  }
  const groupId = record.get('groupId')
  const styleSource = record.get(STYLE_KEY)
  const style =
    styleSource instanceof Y.Map ? readStyle(styleSource) : { ...DEFAULT_STYLE }
  const base = {
    id,
    x,
    y,
    width,
    height,
    rotation,
    order,
    groupId: typeof groupId === 'string' ? groupId : null,
    style,
  }
  if (type === 'text' || type === 'sticky') {
    const text = record.get(TEXT_KEY)
    if (!(text instanceof Y.Text)) return null
    return { ...base, type, text: text.toString() }
  }
  if (type === 'line' || type === 'arrow' || type === 'freehand') {
    const points = readPoints(record.get(POINTS_KEY))
    if (!points) return null
    return { ...base, type, points }
  }
  return { ...base, type: type as 'rectangle' | 'ellipse' | 'diamond' }
}

function applyText(target: Y.Text, next: string) {
  const current = target.toString()
  if (current === next) return
  let prefix = 0
  while (
    prefix < current.length &&
    prefix < next.length &&
    current[prefix] === next[prefix]
  ) {
    prefix += 1
  }
  let suffix = 0
  while (
    suffix < current.length - prefix &&
    suffix < next.length - prefix &&
    current[current.length - 1 - suffix] === next[next.length - 1 - suffix]
  ) {
    suffix += 1
  }
  const remove = current.length - prefix - suffix
  const insert = next.slice(prefix, next.length - suffix)
  if (remove > 0) target.delete(prefix, remove)
  if (insert) target.insert(prefix, insert)
}

function applyPoints(target: Y.Array<Y.Map<number>>, points: Point[]) {
  target.delete(0, target.length)
  if (points.length === 0) return
  target.insert(
    0,
    points.map((point) => {
      const entry = new Y.Map<number>()
      entry.set('x', point.x)
      entry.set('y', point.y)
      return entry
    }),
  )
}

export function createDocumentAdapter(doc: Y.Doc) {
  const elements = doc.getMap<Y.Map<unknown>>(ELEMENTS_KEY)
  const undoManager = new Y.UndoManager(elements, {
    trackedOrigins: new Set<unknown>([LOCAL_ORIGIN]),
    captureTimeout: 0,
  })
  const listeners = new Set<Listener>()
  const historyListeners = new Set<Listener>()

  function readAll(): CanvasElement[] {
    const result: CanvasElement[] = []
    for (const [id, record] of elements) {
      if (!(record instanceof Y.Map)) continue
      const element = readElement(id, record)
      if (element) result.push(element)
    }
    return sortElements(result)
  }

  let snapshot: readonly CanvasElement[] = readAll()

  function refresh() {
    snapshot = readAll()
    for (const listener of listeners) listener()
  }

  elements.observeDeep(refresh)

  let history: HistorySnapshot = {
    canUndo: undoManager.canUndo(),
    canRedo: undoManager.canRedo(),
  }

  function refreshHistory() {
    const next = {
      canUndo: undoManager.canUndo(),
      canRedo: undoManager.canRedo(),
    }
    if (next.canUndo === history.canUndo && next.canRedo === history.canRedo)
      return
    history = next
    for (const listener of historyListeners) listener()
  }

  undoManager.on('stack-item-added', refreshHistory)
  undoManager.on('stack-item-popped', refreshHistory)
  undoManager.on('stack-cleared', refreshHistory)

  function applyPatch(record: Y.Map<unknown>, patch: ElementPatch) {
    for (const key of SCALAR_KEYS) {
      const value = patch[key]
      if (value !== undefined) record.set(key, value)
    }
    if (patch.groupId !== undefined) record.set('groupId', patch.groupId)
    if (patch.style) {
      const style = record.get(STYLE_KEY)
      if (style instanceof Y.Map) {
        for (const [key, value] of Object.entries(patch.style)) {
          if (value !== undefined) style.set(key, value)
        }
      }
    }
    if (patch.text !== undefined) {
      const text = record.get(TEXT_KEY)
      if (text instanceof Y.Text) applyText(text, patch.text)
    }
    if (patch.points) {
      const points = record.get(POINTS_KEY)
      if (points instanceof Y.Array) applyPoints(points, patch.points)
    }
  }

  function write(origin: unknown, action: () => void) {
    doc.transact(action, origin)
  }

  function insertElement(element: CanvasElement) {
    const record = new Y.Map<unknown>()
    record.set('type', element.type)
    for (const key of SCALAR_KEYS) record.set(key, element[key])
    record.set('groupId', element.groupId)
    const style = new Y.Map<unknown>()
    for (const [key, value] of Object.entries(element.style)) {
      style.set(key, value)
    }
    record.set(STYLE_KEY, style)
    const text = 'text' in element ? new Y.Text() : null
    if (text) record.set(TEXT_KEY, text)
    const points = 'points' in element ? new Y.Array<Y.Map<number>>() : null
    if (points) record.set(POINTS_KEY, points)
    elements.set(element.id, record)
    if (text && 'text' in element && element.text) text.insert(0, element.text)
    if (points && 'points' in element) applyPoints(points, element.points)
  }

  return {
    getSnapshot: () => snapshot,

    subscribe(listener: Listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },

    getHistorySnapshot: () => history,

    subscribeHistory(listener: Listener) {
      historyListeners.add(listener)
      return () => historyListeners.delete(listener)
    },

    getElement(id: string) {
      return snapshot.find((element) => element.id === id) ?? null
    },

    getNextOrder() {
      return (
        snapshot.reduce(
          (highest, element) => Math.max(highest, element.order),
          0,
        ) + 10
      )
    },

    createElement(element: CanvasElement, origin: unknown = LOCAL_ORIGIN) {
      write(origin, () => insertElement(element))
    },

    createElements(
      list: readonly CanvasElement[],
      origin: unknown = LOCAL_ORIGIN,
    ) {
      write(origin, () => {
        for (const element of list) insertElement(element)
      })
    },

    updateElement(
      id: string,
      patch: ElementPatch,
      origin: unknown = LOCAL_ORIGIN,
    ) {
      write(origin, () => {
        const record = elements.get(id)
        if (record instanceof Y.Map) applyPatch(record, patch)
      })
    },

    updateElements(
      entries: readonly { id: string; patch: ElementPatch }[],
      origin: unknown = LOCAL_ORIGIN,
    ) {
      write(origin, () => {
        for (const { id, patch } of entries) {
          const record = elements.get(id)
          if (record instanceof Y.Map) applyPatch(record, patch)
        }
      })
    },

    deleteElements(ids: readonly string[], origin: unknown = LOCAL_ORIGIN) {
      write(origin, () => {
        for (const id of ids) elements.delete(id)
      })
    },

    undo() {
      undoManager.undo()
    },

    redo() {
      undoManager.redo()
    },

    destroy() {
      undoManager.destroy()
      elements.unobserveDeep(refresh)
      listeners.clear()
      historyListeners.clear()
    },
  }
}

export type DocumentAdapter = ReturnType<typeof createDocumentAdapter>

export function getContentBounds(
  elements: readonly CanvasElement[],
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

export function createDocumentFromUpdate(update: Uint8Array) {
  const doc = new Y.Doc()
  Y.applyUpdate(doc, update)
  return { doc, document: createDocumentAdapter(doc) }
}

export function decodeDocumentElements(update: Uint8Array) {
  const { doc, document } = createDocumentFromUpdate(update)
  try {
    return document.getSnapshot()
  } finally {
    document.destroy()
    doc.destroy()
  }
}
