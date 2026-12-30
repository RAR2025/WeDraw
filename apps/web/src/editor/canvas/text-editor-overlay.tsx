import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useSyncExternalStore } from 'react'
import { useStore } from 'zustand'
import {
  TEXT_LINE_HEIGHT,
  isTextual,
  type TextualElement,
} from './element-model'
import type { DocumentAdapter } from './document-adapter'
import { textHeight, textHighlightColor } from './text-metrics'
import { worldToScreen } from './viewport-math'
import type { ViewportStore } from './viewport-store'

const STICKY_PADDING = 12

export function TextEditorOverlay({
  store,
  document,
  onDone,
}: {
  store: ViewportStore
  document: DocumentAdapter
  onDone: () => void
}) {
  const editingId = useStore(store, (state) => state.editingId)
  const elements = useSyncExternalStore(
    document.subscribe,
    document.getSnapshot,
  )
  const element = editingId
    ? elements.find((candidate) => candidate.id === editingId)
    : undefined
  if (!element || !isTextual(element)) return null
  return (
    <TextEditor
      key={element.id}
      element={element}
      store={store}
      document={document}
      onDone={onDone}
    />
  )
}

function TextEditor({
  element,
  store,
  document,
  onDone,
}: {
  element: TextualElement
  store: ViewportStore
  document: DocumentAdapter
  onDone: () => void
}) {
  const viewport = useStore(store, (state) => state.viewport)
  const [value, setValue] = useState(element.text)
  const textarea = useRef<HTMLTextAreaElement>(null)
  const finished = useRef(false)

  useEffect(() => {
    const node = textarea.current
    if (!node) return
    node.focus()
    node.select()
  }, [])

  const scale = viewport.scale
  const width = Math.max(element.width * scale, 32)
  const height = Math.max(
    element.height * scale,
    element.style.fontSize * scale,
  )
  const padding = element.type === 'sticky' ? STICKY_PADDING * scale : 0

  useLayoutEffect(() => {
    const node = textarea.current
    if (!node) return
    if (element.type === 'sticky') {
      node.style.height = height + 'px'
      return
    }
    node.style.height = 'auto'
    node.style.height = Math.max(height, node.scrollHeight) + 'px'
  }, [value, height, element.type, element.style.bold, element.style.italic])

  function finish(commit: boolean) {
    if (finished.current) return
    finished.current = true
    if (commit) {
      const text = value.replace(/[ \t]+$/gm, '')
      if (element.type === 'text') {
        if (!text.trim()) {
          document.deleteElements([element.id])
        } else {
          const nextHeight = textHeight(text, element.width, element.style)
          document.updateElement(element.id, { text, height: nextHeight })
        }
      } else {
        document.updateElement(element.id, { text })
      }
    }
    store.getState().setEditing(null)
    onDone()
  }

  const center = worldToScreen(
    {
      x: element.x + element.width / 2,
      y: element.y + element.height / 2,
    },
    viewport,
  )

  return (
    <div
      className="absolute z-20"
      style={{
        left: center.x,
        top: center.y,
        width,
        minHeight: height,
        transform: `translate(-50%, -50%) rotate(${element.rotation}rad)`,
      }}
    >
      <textarea
        ref={textarea}
        aria-label={
          element.type === 'sticky' ? 'Sticky note text' : 'Text element'
        }
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onBlur={() => finish(true)}
        onKeyDown={(event) => {
          event.stopPropagation()
          if (event.key === 'Escape') {
            event.preventDefault()
            finish(false)
          } else if (
            event.key === 'Enter' &&
            (event.metaKey || event.ctrlKey)
          ) {
            event.preventDefault()
            finish(true)
          }
        }}
        spellCheck={false}
        className="block w-full resize-none rounded-sm bg-card/95 p-0 text-foreground shadow-sm ring-2 ring-ring outline-none"
        style={{
          width: '100%',
          minHeight: height,
          padding,
          fontSize: element.style.fontSize * scale,
          fontFamily: element.style.fontFamily,
          fontWeight: element.style.bold ? 'bold' : 'normal',
          fontStyle: element.style.italic ? 'italic' : 'normal',
          textDecoration: element.style.underline ? 'underline' : undefined,
          lineHeight: TEXT_LINE_HEIGHT,
          textAlign: element.style.textAlign,
          color: element.style.stroke,
          background: element.style.highlight
            ? textHighlightColor(element.style)
            : element.type === 'sticky'
              ? element.style.fill
              : undefined,
          caretColor: element.style.stroke,
          overflow: element.type === 'sticky' ? 'auto' : 'hidden',
        }}
      />
    </div>
  )
}
