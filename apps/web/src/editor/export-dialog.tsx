import { useEffect, useState } from 'react'
import { Download, FileImage, FileText, Shapes } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { useToast } from '@/components/ui/toast'
import { errorMessage } from '@/lib/api'
import { downloadBlob } from '@/lib/download'
import { cn } from '@/lib/utils'
import type { CanvasElement } from './canvas/element-model'
import {
  ExportError,
  renderPdf,
  renderPng,
  renderSvg,
} from './canvas/export-renderer'

type ExportFormat = 'png' | 'svg' | 'pdf'
type ExportScope = 'all' | 'selection'

const FORMATS: {
  value: ExportFormat
  label: string
  description: string
  icon: typeof FileImage
}[] = [
  {
    value: 'png',
    label: 'PNG',
    description: 'Image for sharing',
    icon: FileImage,
  },
  {
    value: 'svg',
    label: 'SVG',
    description: 'Scalable vector',
    icon: Shapes,
  },
  {
    value: 'pdf',
    label: 'PDF',
    description: 'Print-ready document',
    icon: FileText,
  },
]

function safeFileName(title: string) {
  const base = title
    .trim()
    .replace(/[/:*?"<>|]+/g, '-')
    .replace(/\s+/g, '-')
    .slice(0, 60)
    .replace(/^-+|-+$/g, '')
  return base || 'WeDraw-drawing'
}

export function ExportDialog({
  open,
  onClose,
  elements,
  selectedIds,
  title,
}: {
  open: boolean
  onClose: () => void
  elements: readonly CanvasElement[]
  selectedIds: string[]
  title: string
}) {
  const { showToast } = useToast()
  const [format, setFormat] = useState<ExportFormat>('png')
  const [scope, setScope] = useState<ExportScope>('all')
  const [transparent, setTransparent] = useState(false)
  const [background, setBackground] = useState('#ffffff')
  const [scale, setScale] = useState(2)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const selectionAvailable =
    selectedIds.length > 0 &&
    elements.some((element) => selectedIds.includes(element.id))

  useEffect(() => {
    if (!open) return
    setError(null)
    if (!selectionAvailable) setScope('all')
  }, [open, selectionAvailable])

  async function runExport() {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const chosen =
        scope === 'selection'
          ? elements.filter((element) => selectedIds.includes(element.id))
          : elements
      if (scope === 'selection' && chosen.length === 0) {
        throw new ExportError(
          'The selected elements are no longer on the canvas. Choose the whole board instead.',
        )
      }
      const name = safeFileName(title)
      if (format === 'png') {
        const blob = await renderPng(chosen, {
          scale,
          transparent,
          background,
        })
        downloadBlob(blob, name + '.png')
      } else if (format === 'svg') {
        const rendered = renderSvg(chosen, { transparent, background })
        downloadBlob(
          new Blob([rendered.svg], { type: 'image/svg+xml;charset=utf-8' }),
          name + '.svg',
        )
      } else {
        const blob = renderPdf(chosen, { transparent, background })
        downloadBlob(blob, name + '.pdf')
      }
      showToast(format.toUpperCase() + ' exported')
      onClose()
    } catch (failure) {
      setError(
        failure instanceof ExportError
          ? failure.message
          : errorMessage(failure),
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!busy) onClose()
      }}
      title="Export drawing"
      description="Download the whole board or only the selected elements."
      footer={
        <>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={busy}
            aria-busy={busy}
            onClick={() => void runExport()}
          >
            <Download size={15} aria-hidden="true" />
            {busy ? 'Exporting…' : 'Export ' + format.toUpperCase()}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <fieldset>
          <legend className="text-xs font-semibold uppercase tracking-wide text-muted">
            Format
          </legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {FORMATS.map(({ value, label, description, icon: Icon }) => (
              <label
                key={value}
                className={cn(
                  'flex cursor-pointer items-start gap-2.5 rounded-xl border border-border p-3 transition-colors hover:bg-secondary/50',
                  format === value &&
                    'border-primary/60 bg-primary/5 ring-1 ring-primary/25',
                )}
              >
                <input
                  type="radio"
                  name="export-format"
                  value={value}
                  checked={format === value}
                  onChange={() => setFormat(value)}
                  className="mt-0.5 accent-primary"
                />
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 text-sm font-medium">
                    <Icon size={14} aria-hidden="true" />
                    {label}
                  </span>
                  <span className="mt-0.5 block text-xs text-muted">
                    {description}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-xs font-semibold uppercase tracking-wide text-muted">
            Scope
          </legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <label
              className={cn(
                'flex cursor-pointer items-center gap-2.5 rounded-xl border border-border px-3 py-2.5 text-sm transition-colors hover:bg-secondary/50',
                scope === 'all' &&
                  'border-primary/60 bg-primary/5 ring-1 ring-primary/25',
              )}
            >
              <input
                type="radio"
                name="export-scope"
                value="all"
                checked={scope === 'all'}
                onChange={() => setScope('all')}
                className="accent-primary"
              />
              <span>
                Whole board
                <span className="ml-1.5 text-xs text-muted">
                  {elements.length} element{elements.length === 1 ? '' : 's'}
                </span>
              </span>
            </label>
            <label
              className={cn(
                'flex items-center gap-2.5 rounded-xl border border-border px-3 py-2.5 text-sm transition-colors',
                selectionAvailable
                  ? 'cursor-pointer hover:bg-secondary/50'
                  : 'opacity-55',
                scope === 'selection' &&
                  'border-primary/60 bg-primary/5 ring-1 ring-primary/25',
              )}
            >
              <input
                type="radio"
                name="export-scope"
                value="selection"
                disabled={!selectionAvailable}
                checked={scope === 'selection' && selectionAvailable}
                onChange={() => setScope('selection')}
                className="accent-primary"
              />
              <span>
                Selection
                <span className="ml-1.5 text-xs text-muted">
                  {selectionAvailable
                    ? selectedIds.length + ' selected'
                    : 'Nothing selected'}
                </span>
              </span>
            </label>
          </div>
        </fieldset>

        {format === 'png' && (
          <fieldset>
            <legend className="text-xs font-semibold uppercase tracking-wide text-muted">
              Resolution
            </legend>
            <div
              className="mt-2 flex flex-wrap gap-2"
              role="group"
              aria-label="PNG resolution"
            >
              {[1, 2, 3].map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={scale === value}
                  onClick={() => setScale(value)}
                  className={cn(
                    'rounded-lg border border-border px-3 py-2 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                    scale === value
                      ? 'border-primary/60 bg-primary/5 text-foreground ring-1 ring-primary/25'
                      : 'text-muted hover:bg-secondary hover:text-foreground',
                  )}
                >
                  {value}x
                  <span className="ml-1 text-xs font-normal text-muted">
                    {value === 1 ? 'standard' : value === 2 ? 'sharp' : 'print'}
                  </span>
                </button>
              ))}
            </div>
          </fieldset>
        )}

        <fieldset className="space-y-2.5">
          <legend className="text-xs font-semibold uppercase tracking-wide text-muted">
            Background
          </legend>
          <label className="flex cursor-pointer items-center gap-2.5 text-sm">
            <input
              type="checkbox"
              checked={transparent}
              onChange={(event) => setTransparent(event.target.checked)}
              className="size-4 accent-primary"
            />
            Transparent background
          </label>
          {!transparent && (
            <label className="flex items-center gap-2.5 text-sm">
              <input
                type="color"
                aria-label="Background color"
                value={background}
                onChange={(event) => setBackground(event.target.value)}
                className="h-8 w-10 cursor-pointer rounded-md border border-border bg-card p-0.5"
              />
              <span className="text-muted">Background color</span>
              <span className="font-mono text-xs text-muted">{background}</span>
            </label>
          )}
        </fieldset>

        {error && (
          <p
            role="alert"
            className="rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger"
          >
            {error}
          </p>
        )}
      </div>
    </Dialog>
  )
}
