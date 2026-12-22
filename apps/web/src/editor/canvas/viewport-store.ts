import { createStore } from 'zustand/vanilla'
import {
  DEFAULT_STYLE,
  type CanvasElement,
  type ElementStyle,
} from './element-model'
import {
  resetViewport,
  resizeViewport,
  type Bounds,
  type Point,
  type Size,
  type Viewport,
} from './viewport-math'

export type Tool =
  | 'pan'
  | 'select'
  | 'rectangle'
  | 'ellipse'
  | 'diamond'
  | 'line'
  | 'arrow'
  | 'freehand'
  | 'text'
  | 'sticky'
  | 'eraser'

export const DRAWING_TOOLS: readonly Tool[] = [
  'rectangle',
  'ellipse',
  'diamond',
  'line',
  'arrow',
  'freehand',
]

export interface DraftState {
  tool: Tool
  start: Point
  current: Point
  points: Point[]
  element: CanvasElement | null
}

interface CanvasState {
  size: Size
  viewport: Viewport
  tool: Tool
  spaceHeld: boolean
  selectedIds: string[]
  editingId: string | null
  draft: DraftState | null
  marquee: Bounds | null
  preview: CanvasElement[] | null
  hiddenIds: string[]
  erasingIds: string[]
  defaults: ElementStyle
  resize: (size: Size) => void
  setViewport: (viewport: Viewport) => void
  setTool: (tool: Tool) => void
  setSpaceHeld: (held: boolean) => void
  setSelection: (ids: string[]) => void
  toggleSelection: (ids: string[]) => void
  clearSelection: () => void
  setEditing: (id: string | null) => void
  setDraft: (draft: DraftState | null) => void
  setMarquee: (marquee: Bounds | null) => void
  setPreview: (preview: CanvasElement[] | null, hiddenIds: string[]) => void
  setErasingIds: (ids: string[]) => void
  setDefaults: (style: ElementStyle) => void
  clearTransient: () => void
}

function sameIds(a: readonly string[], b: readonly string[]) {
  return a.length === b.length && a.every((id, index) => id === b[index])
}

export function createViewportStore(stroke: string = DEFAULT_STYLE.stroke) {
  const size = { width: 0, height: 0 }
  return createStore<CanvasState>()((set) => ({
    size,
    viewport: resetViewport(size),
    tool: 'select',
    spaceHeld: false,
    selectedIds: [],
    editingId: null,
    draft: null,
    marquee: null,
    preview: null,
    hiddenIds: [],
    erasingIds: [],
    defaults: { ...DEFAULT_STYLE, stroke },
    resize: (next) =>
      set((state) => {
        if (
          state.size.width === next.width &&
          state.size.height === next.height
        )
          return state
        return {
          size: next,
          viewport: resizeViewport(state.viewport, state.size, next),
        }
      }),
    setViewport: (viewport) =>
      set((state) => {
        const previous = state.viewport
        if (
          previous.x === viewport.x &&
          previous.y === viewport.y &&
          previous.scale === viewport.scale
        )
          return state
        return { viewport }
      }),
    setTool: (tool) =>
      set((state) => ({
        tool,
        editingId: tool === 'select' ? state.editingId : null,
        selectedIds: tool === 'select' ? state.selectedIds : [],
        draft: null,
        marquee: null,
        preview: null,
        hiddenIds: [],
        erasingIds: [],
      })),
    setSpaceHeld: (spaceHeld) =>
      set((state) => (state.spaceHeld === spaceHeld ? state : { spaceHeld })),
    setSelection: (ids) =>
      set((state) => {
        const sorted = [...new Set(ids)]
        return sameIds(state.selectedIds, sorted)
          ? state
          : { selectedIds: sorted, editingId: null }
      }),
    toggleSelection: (ids) =>
      set((state) => {
        const selected = new Set(state.selectedIds)
        const allSelected = ids.every((id) => selected.has(id))
        for (const id of ids) {
          if (allSelected) selected.delete(id)
          else selected.add(id)
        }
        return { selectedIds: [...selected], editingId: null }
      }),
    clearSelection: () =>
      set((state) =>
        state.selectedIds.length === 0 && state.editingId === null
          ? state
          : { selectedIds: [], editingId: null },
      ),
    setEditing: (editingId) => set({ editingId }),
    setDraft: (draft) => set({ draft }),
    setMarquee: (marquee) => set({ marquee }),
    setPreview: (preview, hiddenIds) => set({ preview, hiddenIds }),
    setErasingIds: (erasingIds) => set({ erasingIds }),
    setDefaults: (defaults) => set({ defaults }),
    clearTransient: () =>
      set((state) =>
        state.draft === null &&
        state.marquee === null &&
        state.preview === null &&
        state.erasingIds.length === 0
          ? state
          : {
              draft: null,
              marquee: null,
              preview: null,
              hiddenIds: [],
              erasingIds: [],
            },
      ),
  }))
}

export type ViewportStore = ReturnType<typeof createViewportStore>

export function isDrawingTool(tool: Tool): boolean {
  return DRAWING_TOOLS.includes(tool)
}
