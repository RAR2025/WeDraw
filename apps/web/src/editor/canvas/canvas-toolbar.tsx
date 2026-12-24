import { useSyncExternalStore } from 'react'
import { useStore } from 'zustand'
import {
  ArrowUpRight,
  Circle,
  Diamond,
  Eraser,
  Hand,
  Minus,
  MousePointer2,
  PenLine,
  Redo2,
  Square,
  StickyNote,
  Type,
  Undo2,
  type LucideIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { DocumentAdapter } from './document-adapter'
import type { Tool, ViewportStore } from './viewport-store'

const tools: {
  tool: Tool
  label: string
  icon: LucideIcon
  shortcut: string
}[] = [
  { tool: 'pan', label: 'Hand', icon: Hand, shortcut: 'H' },
  { tool: 'select', label: 'Select', icon: MousePointer2, shortcut: 'V' },
  { tool: 'rectangle', label: 'Rectangle', icon: Square, shortcut: 'R' },
  { tool: 'ellipse', label: 'Ellipse', icon: Circle, shortcut: 'O' },
  { tool: 'diamond', label: 'Diamond', icon: Diamond, shortcut: 'D' },
  { tool: 'line', label: 'Line', icon: Minus, shortcut: 'L' },
  { tool: 'arrow', label: 'Arrow', icon: ArrowUpRight, shortcut: 'A' },
  { tool: 'freehand', label: 'Pen', icon: PenLine, shortcut: 'P' },
  { tool: 'text', label: 'Text', icon: Type, shortcut: 'T' },
  { tool: 'sticky', label: 'Sticky note', icon: StickyNote, shortcut: 'S' },
  { tool: 'eraser', label: 'Eraser', icon: Eraser, shortcut: 'E' },
]

export function CanvasToolbar({
  store,
  document,
}: {
  store: ViewportStore
  document: DocumentAdapter
}) {
  const activeTool = useStore(store, (state) => state.tool)
  const history = useSyncExternalStore(
    document.subscribeHistory,
    document.getHistorySnapshot,
  )

  return (
    <div
      role="toolbar"
      aria-label="Canvas tools"
      aria-orientation="vertical"
      className="absolute left-3 top-1/2 z-10 flex max-h-[calc(100%-10rem)] w-max -translate-y-1/2 flex-col items-center gap-0.5 overflow-y-auto rounded-xl border border-border bg-card/95 p-1 shadow-lg backdrop-blur sm:left-4"
    >
      {tools.map(({ tool, label, icon: Icon, shortcut }) => (
        <Button
          key={tool}
          variant={activeTool === tool ? 'secondary' : 'ghost'}
          size="icon-sm"
          aria-label={`${label} tool`}
          aria-pressed={activeTool === tool}
          title={`${label} (${shortcut})`}
          onClick={() => store.getState().setTool(tool)}
        >
          <Icon size={17} aria-hidden="true" />
        </Button>
      ))}
      <div aria-hidden="true" className="my-0.5 h-px w-5 shrink-0 bg-border" />
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Undo"
        aria-keyshortcuts="Control+Z"
        title="Undo (Ctrl+Z)"
        disabled={!history.canUndo}
        onClick={() => document.undo()}
      >
        <Undo2 size={17} aria-hidden="true" />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Redo"
        aria-keyshortcuts="Control+Shift+Z"
        title="Redo (Ctrl+Shift+Z)"
        disabled={!history.canRedo}
        onClick={() => document.redo()}
      >
        <Redo2 size={17} aria-hidden="true" />
      </Button>
    </div>
  )
}
