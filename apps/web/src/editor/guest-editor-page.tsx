import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from 'react'
import { Doc, encodeStateAsUpdate } from 'yjs'
import { IndexeddbPersistence } from 'y-indexeddb'
import {
  AlertCircle,
  Download,
  FilePlus2,
  Import,
  Keyboard,
  LogIn,
  Menu as MenuIcon,
  Palette,
  Trash2,
  Upload,
  UserPlus,
} from 'lucide-react'
import { useNavigate } from 'react-router'
import { useSession } from '@/auth/session'
import { BrandMark } from '@/components/brand'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Menu } from '@/components/ui/menu'
import { useToast } from '@/components/ui/toast'
import { errorMessage } from '@/lib/api'
import { useCreateBoard } from '@/lib/boards'
import { downloadBlob } from '@/lib/download'
import { ThemeToggle } from '@/theme/theme-toggle'

import { CanvasViewport } from './canvas/canvas-viewport'
import { ExportDialog } from './export-dialog'
import { createDocumentAdapter } from './canvas/document-adapter'
import {
  DEFAULT_STYLE,
  type CanvasElement,
  type ElementStyle,
} from './canvas/element-model'
import type { Tool } from './canvas/viewport-store'
import type { Viewport } from './canvas/viewport-math'

const GUEST_DOC_ID = 'collabdraw:guest:board:v1'
const TOOL_KEY = 'collabdraw:local:tool:v1'
const GRID_KEY = 'collabdraw:local:grid:v1'
const VIEWPORT_KEY = 'collabdraw:local:viewport:v1'
const STYLE_KEY = 'collabdraw:local:style:v1'
const IMPORT_MARKER_KEY = 'collabdraw:guest:import-pending:v1'

type LocalSaveStatus =
  | 'Loading local drawing'
  | 'Saving locally'
  | 'Saved locally'
  | 'Storage unavailable'

function readGridVisible() {
  try {
    return localStorage.getItem(GRID_KEY) !== 'false'
  } catch {
    return true
  }
}

function readTool(): Tool {
  try {
    const value = localStorage.getItem(TOOL_KEY)
    const tools: readonly Tool[] = [
      'pan',
      'select',
      'rectangle',
      'ellipse',
      'diamond',
      'line',
      'arrow',
      'freehand',
      'text',
      'sticky',
      'eraser',
    ]
    return tools.includes(value as Tool) ? (value as Tool) : 'select'
  } catch {
    return 'select'
  }
}

function readViewport(): Viewport | undefined {
  try {
    const value = JSON.parse(
      localStorage.getItem(VIEWPORT_KEY) ?? 'null',
    ) as Partial<Viewport> | null
    if (
      value &&
      typeof value.x === 'number' &&
      typeof value.y === 'number' &&
      typeof value.scale === 'number' &&
      Number.isFinite(value.x) &&
      Number.isFinite(value.y) &&
      value.scale >= 0.1 &&
      value.scale <= 5
    ) {
      return { x: value.x, y: value.y, scale: value.scale }
    }
  } catch {
    // Invalid preference values fall back to the default viewport.
  }
  return undefined
}

function readDefaults(): ElementStyle {
  try {
    const value = JSON.parse(
      localStorage.getItem(STYLE_KEY) ?? 'null',
    ) as Partial<ElementStyle> | null
    if (!value) return { ...DEFAULT_STYLE }
    return {
      ...DEFAULT_STYLE,
      fill: typeof value.fill === 'string' ? value.fill : DEFAULT_STYLE.fill,
      stroke:
        typeof value.stroke === 'string' ? value.stroke : DEFAULT_STYLE.stroke,
      strokeWidth:
        typeof value.strokeWidth === 'number' &&
        Number.isFinite(value.strokeWidth)
          ? Math.max(0, value.strokeWidth)
          : DEFAULT_STYLE.strokeWidth,
      opacity:
        typeof value.opacity === 'number' && Number.isFinite(value.opacity)
          ? Math.min(1, Math.max(0, value.opacity))
          : DEFAULT_STYLE.opacity,
      fontSize:
        typeof value.fontSize === 'number' && Number.isFinite(value.fontSize)
          ? Math.max(4, value.fontSize)
          : DEFAULT_STYLE.fontSize,
      fontFamily:
        typeof value.fontFamily === 'string'
          ? value.fontFamily
          : DEFAULT_STYLE.fontFamily,
      textAlign:
        value.textAlign === 'center' || value.textAlign === 'right'
          ? value.textAlign
          : 'left',
    }
  } catch {
    return { ...DEFAULT_STYLE }
  }
}

function isEditableElement(value: unknown): value is CanvasElement {
  if (!value || typeof value !== 'object') return false
  const element = value as Record<string, unknown>
  if (
    typeof element.id !== 'string' ||
    typeof element.type !== 'string' ||
    typeof element.x !== 'number' ||
    typeof element.y !== 'number' ||
    typeof element.width !== 'number' ||
    typeof element.height !== 'number' ||
    typeof element.rotation !== 'number' ||
    typeof element.order !== 'number'
  ) {
    return false
  }
  if (
    !Number.isFinite(element.x) ||
    !Number.isFinite(element.y) ||
    !Number.isFinite(element.width) ||
    !Number.isFinite(element.height) ||
    !Number.isFinite(element.rotation) ||
    !Number.isFinite(element.order)
  ) {
    return false
  }
  if (
    element.width < 0 ||
    element.height < 0 ||
    (element.style !== undefined &&
      (typeof element.style !== 'object' || element.style === null))
  ) {
    return false
  }
  const supported = [
    'rectangle',
    'ellipse',
    'diamond',
    'line',
    'arrow',
    'freehand',
    'text',
    'sticky',
  ]
  if (!supported.includes(element.type)) return false
  if (element.type === 'text' || element.type === 'sticky') {
    return typeof element.text === 'string'
  }
  if (['line', 'arrow', 'freehand'].includes(element.type)) {
    return (
      Array.isArray(element.points) &&
      element.points.length <= 100000 &&
      element.points.every(
        (point) =>
          typeof point === 'object' &&
          point !== null &&
          typeof (point as Record<string, unknown>).x === 'number' &&
          typeof (point as Record<string, unknown>).y === 'number',
      )
    )
  }
  return true
}

export default function GuestEditorPage() {
  const { user } = useSession()
  const navigate = useNavigate()
  const { showToast } = useToast()
  const createBoard = useCreateBoard()
  const [canvas, setCanvas] = useState<{
    doc: Doc
    document: ReturnType<typeof createDocumentAdapter>
  }>()
  const [saveStatus, setSaveStatus] = useState<LocalSaveStatus>(
    'Loading local drawing',
  )
  const [replaceOpen, setReplaceOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [clearOpen, setClearOpen] = useState(false)
  const [gridVisible, setGridVisible] = useState(readGridVisible)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [pendingImport, setPendingImport] = useState<CanvasElement[] | null>(
    null,
  )
  const fileInputRef = useRef<HTMLInputElement>(null)
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  )
  const importOfferedRef = useRef(false)
  const viewportTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  )
  const initialViewport = readViewport()
  const persistTool = useCallback((tool: Tool) => {
    try {
      localStorage.setItem(TOOL_KEY, tool)
    } catch {
      // Preferences remain in memory when browser storage is restricted.
    }
  }, [])
  const persistViewport = useCallback((viewport: Viewport) => {
    clearTimeout(viewportTimerRef.current)
    viewportTimerRef.current = setTimeout(() => {
      try {
        localStorage.setItem(VIEWPORT_KEY, JSON.stringify(viewport))
      } catch {
        // Viewport preference remains in memory if storage is restricted.
      }
    }, 200)
  }, [])
  const persistDefaults = useCallback((defaults: ElementStyle) => {
    try {
      localStorage.setItem(STYLE_KEY, JSON.stringify(defaults))
    } catch {
      // Drawing styles remain in memory if preferences cannot be saved.
    }
  }, [])

  useEffect(() => {
    let provider: IndexeddbPersistence | null = null
    let active = true
    const doc = new Doc()
    const document = createDocumentAdapter(doc)
    setCanvas({ doc, document })

    try {
      provider = new IndexeddbPersistence(GUEST_DOC_ID, doc)
      provider.on('synced', () => {
        if (!active) return
        setSaveStatus('Saved locally')
      })
      void provider.whenSynced
        .then(() => {
          if (active) setSaveStatus('Saved locally')
        })
        .catch(() => {
          if (active) setSaveStatus('Storage unavailable')
        })
      const onUpdate = () => {
        if (!active) return
        setSaveStatus('Saving locally')
        clearTimeout(saveTimerRef.current)
        saveTimerRef.current = setTimeout(() => {
          if (active) setSaveStatus('Saved locally')
        }, 350)
      }
      doc.on('update', onUpdate)
      return () => {
        active = false
        clearTimeout(saveTimerRef.current)
        clearTimeout(viewportTimerRef.current)
        doc.off('update', onUpdate)
        provider?.destroy()
        document.destroy()
        doc.destroy()
      }
    } catch {
      setSaveStatus('Storage unavailable')
      return () => {
        active = false
        document.destroy()
        doc.destroy()
      }
    }
  }, [])

  useEffect(() => {
    if (!user || importOfferedRef.current) return
    try {
      if (localStorage.getItem(IMPORT_MARKER_KEY) !== 'true') return
    } catch {
      return
    }
    const elements = canvas?.document.getSnapshot() ?? []
    if (elements.length === 0) {
      try {
        localStorage.removeItem(IMPORT_MARKER_KEY)
      } catch {
        // The marker is best-effort preference state.
      }
      return
    }
    importOfferedRef.current = true
    setImportOpen(true)
  }, [user, canvas])

  function clearCanvas() {
    if (!canvas) return
    const ids = canvas.document.getSnapshot().map((element) => element.id)
    if (ids.length > 0) canvas.document.deleteElements(ids)
  }

  function exportEditable() {
    if (!canvas) return
    const payload = {
      format: 'collabdraw',
      version: 1,
      elements: canvas.document.getSnapshot(),
    }
    downloadBlob(
      new Blob([JSON.stringify(payload)], { type: 'application/json' }),
      'WeDraw-drawing.collabdraw.json',
    )
  }

  function handleImport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (file.size > 10 * 1024 * 1024) {
      showToast('That CollabDraw file is too large', 'error')
      return
    }
    void file.text().then(
      (text) => {
        try {
          const payload = JSON.parse(text) as Record<string, unknown>
          if (
            payload.format !== 'collabdraw' ||
            payload.version !== 1 ||
            !Array.isArray(payload.elements) ||
            payload.elements.length > 10000 ||
            !payload.elements.every(isEditableElement)
          )
            throw new Error('Invalid document')
          setPendingImport(payload.elements)
          setReplaceOpen(true)
        } catch {
          showToast('This is not a valid CollabDraw file', 'error')
        }
      },
      () => showToast('The CollabDraw file could not be read', 'error'),
    )
  }

  function applyImported() {
    if (!canvas || !pendingImport) return
    clearCanvas()
    canvas.document.createElements(pendingImport)
    if (typeof pendingImport[0]?.id === 'string') {
      showToast('Drawing imported')
    }
    setPendingImport(null)
    setReplaceOpen(false)
  }

  function saveGuestToCloud() {
    if (!canvas || createBoard.isPending) return
    const update = encodeStateAsUpdate(canvas.doc)
    createBoard.mutate(
      { title: 'Guest drawing' },
      {
        onSuccess: ({ data }) => {
          try {
            localStorage.removeItem(IMPORT_MARKER_KEY)
          } catch {
            // Import success is still confirmed by the board response.
          }
          setImportOpen(false)
          showToast('Board created')
          void navigate('/board/' + data.id, {
            state: { initialGuestUpdate: update },
          })
        },
        onError: (failure) => showToast(errorMessage(failure), 'error'),
      },
    )
  }

  function startAuthentication(path: '/login' | '/signup') {
    try {
      localStorage.setItem(IMPORT_MARKER_KEY, 'true')
    } catch {
      // Authentication can proceed even when preferences cannot persist.
    }
    void navigate(path, { state: { from: { pathname: '/dashboard' } } })
  }

  const persistenceUnavailable = saveStatus === 'Storage unavailable'
  return (
    <div className="relative h-dvh overflow-hidden bg-background">
      <header className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-start justify-between gap-2 p-2.5 sm:p-4">
        <div className="pointer-events-auto flex shrink-0 items-center gap-1 rounded-full border border-border bg-card p-1 pr-3 shadow-sm dark:bg-secondary">
          <Menu
            label="Local drawing menu"
            trigger={
              <span className="flex size-8 items-center justify-center">
                <MenuIcon size={16} aria-hidden="true" />
              </span>
            }
            triggerClassName="rounded-full text-muted outline-none hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring dark:hover:bg-card"
            align="start"
            items={[
              {
                label: 'New drawing',
                icon: FilePlus2,
                onSelect: clearCanvas,
              },
              {
                label: 'Clear canvas',
                icon: Trash2,
                tone: 'danger',
                onSelect: () => setClearOpen(true),
              },
              {
                label: 'Export drawing…',
                icon: Download,
                onSelect: () => setExportOpen(true),
              },
              {
                label: 'Export editable file',
                icon: Upload,
                onSelect: exportEditable,
              },
              {
                label: 'Import editable file',
                icon: Import,
                onSelect: () => fileInputRef.current?.click(),
              },
              {
                label: 'Keyboard shortcuts',
                icon: Keyboard,
                onSelect: () => setShortcutsOpen(true),
              },
              {
                label: gridVisible ? 'Hide grid' : 'Show grid',
                icon: Palette,
                onSelect: () => {
                  const next = !gridVisible
                  setGridVisible(next)
                  try {
                    localStorage.setItem(GRID_KEY, String(next))
                  } catch {
                    // Grid remains usable with in-memory preference state.
                  }
                },
              },
              ...(!user
                ? [
                    {
                      label: 'Login',
                      icon: LogIn,
                      onSelect: () => startAuthentication('/login'),
                    },
                    {
                      label: 'Sign up',
                      icon: UserPlus,
                      onSelect: () => startAuthentication('/signup'),
                    },
                  ]
                : []),
            ]}
          />
          <span aria-hidden="true" className="h-4 w-px bg-border" />
          <div className="ml-1 flex items-center gap-1">
            <BrandMark className="size-7" />
            <span className="text-sm font-bold tracking-tight text-foreground">
              We<span className="text-sky-700 dark:text-sky-400">Draw</span>
            </span>
          </div>
        </div>
        <div className="pointer-events-auto flex shrink-0 items-center gap-1 rounded-xl border border-border bg-card/95 p-1 shadow-lg backdrop-blur">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Export drawing"
            title="Export drawing"
            onClick={() => setExportOpen(true)}
          >
            <Download size={16} aria-hidden="true" />
          </Button>
          <ThemeToggle compact />
          {user ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => void navigate('/dashboard')}
            >
              Dashboard
            </Button>
          ) : (
            <>
              <Button
                variant="outline"
                size="sm"
                className="hidden h-8 min-h-8 w-8 px-0 text-sm sm:flex sm:w-auto sm:px-2.5"
                aria-label="Login"
                title="Login"
                onClick={() => startAuthentication('/login')}
              >
                <LogIn size={14} aria-hidden="true" />
                <span className="hidden sm:inline">Login</span>
              </Button>
              <Button
                size="sm"
                className="h-8 min-h-8 px-2 text-sm sm:px-2.5"
                onClick={() => startAuthentication('/signup')}
              >
                Sign up
              </Button>
            </>
          )}
        </div>
      </header>

      <div className="absolute inset-0 flex">
        {canvas ? (
          <CanvasViewport
            document={canvas.document}
            readOnly={false}
            peers={[]}
            onCursor={() => undefined}
            gridVisible={gridVisible}
            initialTool={readTool()}
            onToolChange={persistTool}
            {...(initialViewport ? { initialViewport } : {})}
            initialDefaults={readDefaults()}
            onViewportChange={persistViewport}
            onDefaultsChange={persistDefaults}
            onSelectionChange={setSelectedIds}
            floatingHeader
          />
        ) : (
          <div
            className="flex-1"
            aria-busy="true"
            aria-label="Loading local drawing"
          />
        )}
      </div>
      <span className="sr-only" role="status" aria-live="polite">
        {saveStatus}
      </span>
      {persistenceUnavailable && (
        <div
          role="alert"
          className="absolute bottom-16 left-3 z-20 flex max-w-[calc(100%-5.5rem)] items-start gap-2 rounded-xl border border-danger/30 bg-card/95 px-3 py-2 text-xs text-danger shadow-lg backdrop-blur sm:bottom-4 sm:left-4"
        >
          <AlertCircle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span>
            This drawing can't be saved by this browser. It will remain available
            until you close this tab.
          </span>
        </div>
      )}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,.collabdraw"
        className="hidden"
        onChange={handleImport}
      />

      <Dialog
        open={clearOpen}
        onClose={() => setClearOpen(false)}
        title="Clear canvas"
        description="This removes every element from this browser drawing."
        footer={
          <>
            <Button variant="outline" onClick={() => setClearOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                clearCanvas()
                setClearOpen(false)
                showToast('Canvas cleared')
              }}
            >
              Clear canvas
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">
          You may export the drawing before clearing it.
        </p>
      </Dialog>

      <Dialog
        open={replaceOpen}
        onClose={() => setReplaceOpen(false)}
        title="Replace local drawing?"
        description="Importing will replace the current canvas."
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => {
                setReplaceOpen(false)
                setPendingImport(null)
              }}
            >
              Cancel
            </Button>
            <Button onClick={applyImported}>Replace and import</Button>
          </>
        }
      >
        <p className="text-sm text-muted">
          The current drawing will be replaced in IndexedDB after confirmation.
        </p>
      </Dialog>

      <Dialog
        open={importOpen}
        onClose={() => {
          try {
            localStorage.removeItem(IMPORT_MARKER_KEY)
          } catch {
            // Closing the dialog must not block local drawing.
          }
          setImportOpen(false)
          void navigate('/dashboard')
        }}
        title="Save your drawing to the cloud?"
        description="Your current drawing is saved on this device. Would you like to add it to your CollabDraw account?"
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => {
                try {
                  localStorage.removeItem(IMPORT_MARKER_KEY)
                } catch {
                  // Declining remains a local-only action.
                }
                setImportOpen(false)
                void navigate('/dashboard')
              }}
            >
              Continue without importing
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                try {
                  localStorage.removeItem(IMPORT_MARKER_KEY)
                } catch {
                  // Returning to local mode remains available.
                }
                setImportOpen(false)
                void navigate('/local')
              }}
            >
              Return to local drawing
            </Button>
            <Button disabled={createBoard.isPending} onClick={saveGuestToCloud}>
              {createBoard.isPending ? 'Creating board…' : 'Save to my account'}
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">
          This creates one new cloud board. Your local drawing will remain
          available.
        </p>
      </Dialog>

      <ExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        elements={canvas?.document.getSnapshot() ?? []}
        selectedIds={selectedIds}
        title="WeDraw drawing"
      />

      <Dialog
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
        title="Keyboard shortcuts"
        footer={<Button onClick={() => setShortcutsOpen(false)}>Close</Button>}
      >
        <div className="grid grid-cols-2 gap-2 text-sm">
          {[
            ['V', 'Select'],
            ['R', 'Rectangle'],
            ['O', 'Ellipse'],
            ['D', 'Diamond'],
            ['L', 'Line'],
            ['A', 'Arrow'],
            ['P', 'Pen'],
            ['T', 'Text'],
            ['S', 'Sticky note'],
            ['E', 'Eraser'],
            ['H', 'Hand'],
            ['Ctrl+Z', 'Undo'],
            ['Ctrl+Shift+Z', 'Redo'],
          ].map(([key, label]) => (
            <div
              key={key}
              className="flex items-center justify-between rounded-lg bg-secondary px-3 py-2"
            >
              <span>{label}</span>
              <kbd className="rounded border border-border bg-card px-1.5 py-0.5">
                {key}
              </kbd>
            </div>
          ))}
        </div>
      </Dialog>
    </div>
  )
}
