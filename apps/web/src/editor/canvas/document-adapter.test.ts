import { describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import {
  createDocumentAdapter,
  createDocumentFromUpdate,
  decodeDocumentElements,
  LOCAL_ORIGIN,
} from './document-adapter'
import { createElement } from './element-ops'
import type { CanvasElement } from './element-model'

function setup() {
  const doc = new Y.Doc()
  const adapter = createDocumentAdapter(doc)
  return { doc, adapter }
}

function sample(
  type: Parameters<typeof createElement>[0]['type'],
  order: number,
) {
  const box = { x: 10, y: 20, width: 120, height: 60 }
  if (type === 'line' || type === 'arrow' || type === 'freehand') {
    return {
      ...createElement({
        type,
        box,
        points: [
          { x: 0, y: 0 },
          { x: 40, y: 20 },
          { x: 120, y: 60 },
        ],
      }),
      order,
    }
  }
  if (type === 'text' || type === 'sticky') {
    return { ...createElement({ type, box, text: type + ' content' }), order }
  }
  return { ...createElement({ type, box }), order }
}

function pointsOf(
  adapter: ReturnType<typeof createDocumentAdapter>,
  id: string,
) {
  const element = adapter.getElement(id)
  if (!element || !('points' in element)) {
    throw new Error('Expected a linear element')
  }
  return element.points
}

const allTypes = [
  'rectangle',
  'ellipse',
  'diamond',
  'line',
  'arrow',
  'freehand',
  'text',
  'sticky',
] as const

describe('document adapter', () => {
  it('round-trips every element type with nested style, text, and points', () => {
    const { adapter } = setup()
    const elements = allTypes.map((type, index) =>
      sample(type, (index + 1) * 10),
    )
    for (const element of elements) adapter.createElement(element)
    const snapshot = adapter.getSnapshot()
    expect(snapshot).toHaveLength(elements.length)
    for (const element of elements) {
      expect(snapshot.find(({ id }) => id === element.id)).toEqual(element)
    }
  })

  it('updates nested style and text properties in place', () => {
    const { adapter } = setup()
    const text = sample('text', 10)
    adapter.createElement(text)
    adapter.updateElement(text.id, {
      style: { fill: '#ff0000', strokeWidth: 6, textAlign: 'center' },
      text: 'Edited copy',
      x: 50,
    })
    const updated = adapter.getElement(text.id)
    expect(updated).toMatchObject({
      x: 50,
      text: 'Edited copy',
      style: { fill: '#ff0000', strokeWidth: 6, textAlign: 'center' },
    })
  })

  it('reads legacy text styles as plain text and persists formatting in Yjs updates', () => {
    const { adapter, doc } = setup()
    const text = sample('text', 10)
    adapter.createElement(text)
    const style = doc
      .getMap<Y.Map<unknown>>('elements')
      .get(text.id)
      ?.get('style')
    if (!(style instanceof Y.Map)) throw new Error('Missing text style')
    for (const key of ['bold', 'italic', 'underline', 'highlight'])
      style.delete(key)
    style.set('bold', 'true')
    expect(adapter.getElement(text.id)?.style).toMatchObject({
      bold: false,
      italic: false,
      underline: false,
      highlight: false,
    })

    const formatting = {
      bold: true,
      italic: true,
      underline: true,
      highlight: true,
    }
    adapter.updateElement(text.id, { style: formatting })
    const restored = decodeDocumentElements(Y.encodeStateAsUpdate(doc))
    expect(restored[0]?.style).toMatchObject(formatting)
  })

  it('treats one transaction across several elements as one undo step', () => {
    const { adapter } = setup()
    const first = sample('rectangle', 10)
    const second = sample('ellipse', 20)
    adapter.createElement(first)
    adapter.createElement(second)
    const before = adapter.getSnapshot()
    adapter.updateElements([
      { id: first.id, patch: { x: 400 } },
      { id: second.id, patch: { style: { fill: '#000000' } } },
    ])
    expect(adapter.getElement(first.id)?.x).toBe(400)
    adapter.undo()
    expect(adapter.getSnapshot()).toEqual(before)
    adapter.redo()
    expect(adapter.getElement(first.id)?.x).toBe(400)
    expect(adapter.getElement(second.id)?.style.fill).toBe('#000000')
  })

  it('undoes creation, point edits, text edits, and deletion', () => {
    const { adapter } = setup()
    const stroke = sample('freehand', 10)
    adapter.createElement(stroke)
    adapter.updateElement(stroke.id, {
      points: [
        { x: 0, y: 0 },
        { x: 10, y: 10 },
      ],
      width: 10,
      height: 10,
    })
    expect(pointsOf(adapter, stroke.id)).toHaveLength(2)
    adapter.undo()
    expect(pointsOf(adapter, stroke.id)).toHaveLength(3)
    adapter.deleteElements([stroke.id])
    expect(adapter.getElement(stroke.id)).toBeNull()
    adapter.undo()
    expect(adapter.getElement(stroke.id)).not.toBeNull()
    adapter.undo()
    expect(adapter.getElement(stroke.id)).toBeNull()
    adapter.redo()
    expect(adapter.getElement(stroke.id)).not.toBeNull()
  })

  it('excludes transactions from other origins from local history', () => {
    const { adapter } = setup()
    const element = sample('rectangle', 10)
    adapter.createElement(element, 'remote')
    expect(adapter.getHistorySnapshot().canUndo).toBe(false)
    adapter.updateElement(element.id, { x: 75 })
    expect(adapter.getHistorySnapshot().canUndo).toBe(true)
    adapter.undo()
    expect(adapter.getElement(element.id)?.x).toBe(element.x)
    expect(adapter.getElement(element.id)).not.toBeNull()
  })

  it('notifies history subscribers and orders elements by order then id', () => {
    const { adapter } = setup()
    const listener = vi.fn()
    const unsubscribe = adapter.subscribeHistory(listener)
    const second = sample('ellipse', 20)
    const first = sample('rectangle', 10)
    adapter.createElement(second)
    adapter.createElement(first)
    expect(adapter.getSnapshot().map(({ id }) => id)).toEqual([
      first.id,
      second.id,
    ])
    adapter.updateElements([{ id: first.id, patch: { order: 30 } }])
    expect(adapter.getSnapshot().map(({ id }) => id)).toEqual([
      second.id,
      first.id,
    ])
    expect(listener).toHaveBeenCalled()
    expect(adapter.getNextOrder()).toBe(40)
    unsubscribe()
  })

  it('skips malformed element records', () => {
    const { doc, adapter } = setup()
    const elements = doc.getMap<Y.Map<unknown>>('elements')
    const broken = new Y.Map<unknown>()
    broken.set('type', 'rectangle')
    broken.set('x', 'not a number')
    elements.set('broken', broken)
    const valid: CanvasElement = sample('rectangle', 10)
    adapter.createElement(valid)
    expect(adapter.getSnapshot().map(({ id }) => id)).toEqual([valid.id])
    expect(LOCAL_ORIGIN).toBe('wedraw:local')
  })
  it('reconstructs a read-only preview document from a Yjs state update', () => {
    const { doc, adapter } = setup()
    const element = sample('sticky', 10)
    adapter.createElement(element)
    const update = Y.encodeStateAsUpdate(doc)

    const preview = createDocumentFromUpdate(update)
    try {
      expect(preview.document.getSnapshot()).toHaveLength(1)
      expect(preview.document.getSnapshot()[0]?.id).toBe(element.id)
      expect(preview.document.getSnapshot()[0]?.type).toBe('sticky')
    } finally {
      preview.document.destroy()
      preview.doc.destroy()
    }

    const decoded = decodeDocumentElements(update)
    expect(decoded.map(({ id }) => id)).toEqual([element.id])
  })
})
