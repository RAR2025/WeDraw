import { useEffect } from 'react'
import type { DocumentAdapter } from './document-adapter'
import { isTextual, type CanvasElement } from './element-model'
import {
  bringForward,
  clipboardElements,
  copyToClipboard,
  pastedElements,
  sendBackward,
  setGroup,
} from './element-ops'
import type { Tool, ViewportStore } from './viewport-store'

const TOOL_KEYS: Record<string, Tool> = {
  v: 'select',
  h: 'pan',
  r: 'rectangle',
  o: 'ellipse',
  d: 'diamond',
  l: 'line',
  a: 'arrow',
  p: 'freehand',
  t: 'text',
  s: 'sticky',
  e: 'eraser',
}

function isEditableTarget(target: EventTarget | null) {
  return (
    target instanceof Element &&
    Boolean(
      target.closest(
        'input, textarea, select, [contenteditable="true"], [role="textbox"]',
      ),
    )
  )
}

export function useEditorShortcuts({
  store,
  document,
  cancelInteraction,
  readOnly,
}: {
  store: ViewportStore
  document: DocumentAdapter
  cancelInteraction: () => void
  readOnly: boolean
}) {
  useEffect(() => {
    if (readOnly) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || isEditableTarget(event.target)) return
      const state = store.getState()
      const elements = document.getSnapshot()
      const selected = elements.filter((element) =>
        state.selectedIds.includes(element.id),
      )
      const selectedSet = new Set(state.selectedIds)
      const mod = event.ctrlKey || event.metaKey

      function paste(source: readonly CanvasElement[]) {
        if (source.length === 0) return
        const start = document.getNextOrder()
        const prepared = pastedElements(source).map((element, index) => ({
          ...element,
          order: start + index * 10,
        }))
        document.createElements(prepared)
        store.getState().setTool('select')
        store.getState().setSelection(prepared.map((element) => element.id))
      }

      if (mod) {
        const key = event.key.toLowerCase()
        if (key === 'z') {
          event.preventDefault()
          if (event.shiftKey) document.redo()
          else document.undo()
          return
        }
        if (key === 'y') {
          event.preventDefault()
          document.redo()
          return
        }
        if (key === 'a') {
          event.preventDefault()
          store.getState().setSelection(elements.map((element) => element.id))
          return
        }
        if (key === 'c' && selected.length > 0) {
          event.preventDefault()
          copyToClipboard(selected)
          return
        }
        if (key === 'x' && selected.length > 0) {
          event.preventDefault()
          copyToClipboard(selected)
          document.deleteElements(selected.map((element) => element.id))
          store.getState().clearSelection()
          return
        }
        if (key === 'v') {
          event.preventDefault()
          paste(clipboardElements() ?? [])
          return
        }
        if (key === 'd' && selected.length > 0) {
          event.preventDefault()
          paste(selected)
          return
        }
        if (key === 'g' && selected.length > 0) {
          event.preventDefault()
          const entries = setGroup(
            elements,
            selectedSet,
            event.shiftKey ? null : crypto.randomUUID(),
          )
          if (entries.length > 0) {
            document.updateElements(
              entries.map(({ id, groupId }) => ({ id, patch: { groupId } })),
            )
            if (event.shiftKey)
              store.getState().setSelection(entries.map(({ id }) => id))
          }
          return
        }
        return
      }

      if (event.key === 'Escape') {
        if (
          state.draft ||
          state.preview ||
          state.marquee ||
          state.erasingIds.length > 0
        ) {
          event.preventDefault()
          cancelInteraction()
          return
        }
        if (state.editingId) {
          event.preventDefault()
          store.getState().setEditing(null)
          return
        }
        if (state.selectedIds.length > 0) {
          event.preventDefault()
          store.getState().clearSelection()
          return
        }
        if (state.tool !== 'select') {
          event.preventDefault()
          store.getState().setTool('select')
        }
        return
      }

      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (selected.length === 0) return
        event.preventDefault()
        document.deleteElements(selected.map((element) => element.id))
        store.getState().clearSelection()
        return
      }

      if (event.key === 'Enter') {
        if (selected.length === 1 && isTextual(selected[0]!)) {
          event.preventDefault()
          store.getState().setEditing(selected[0]!.id)
        }
        return
      }

      if (event.key === '[') {
        const entries = sendBackward(elements, selectedSet)
        if (entries) {
          event.preventDefault()
          document.updateElements(
            entries.map(({ id, order }) => ({ id, patch: { order } })),
          )
        }
        return
      }
      if (event.key === ']') {
        const entries = bringForward(elements, selectedSet)
        if (entries) {
          event.preventDefault()
          document.updateElements(
            entries.map(({ id, order }) => ({ id, patch: { order } })),
          )
        }
        return
      }

      if (event.key.startsWith('Arrow') && selected.length > 0) {
        event.preventDefault()
        const step = event.shiftKey ? 10 : 1
        const dx =
          event.key === 'ArrowRight'
            ? step
            : event.key === 'ArrowLeft'
              ? -step
              : 0
        const dy =
          event.key === 'ArrowDown' ? step : event.key === 'ArrowUp' ? -step : 0
        document.updateElements(
          selected.map((element) => ({
            id: element.id,
            patch: { x: element.x + dx, y: element.y + dy },
          })),
        )
        return
      }

      const tool = TOOL_KEYS[event.key.toLowerCase()]
      if (tool && !event.altKey) {
        event.preventDefault()
        store.getState().setTool(tool)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [cancelInteraction, document, readOnly, store])
}
