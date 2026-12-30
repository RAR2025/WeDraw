import { useSyncExternalStore } from 'react'
import { useStore } from 'zustand'
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Bold,
  Group,
  Highlighter,
  Italic,
  Underline,
  Ungroup,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  FILL_SWATCHES,
  STROKE_SWATCHES,
  isTextual,
  type CanvasElement,
  type ElementPatch,
  type ElementStyle,
  type TextAlign,
} from './element-model'
import type { DocumentAdapter } from './document-adapter'
import { bringForward, sendBackward, setGroup } from './element-ops'
import { elementsBounds } from './element-geometry'
import { textHeight } from './text-metrics'
import { cn } from '@/lib/utils'
import type { ViewportStore } from './viewport-store'

const FONT_SIZES = [12, 14, 16, 18, 24, 32, 40, 48]
const STROKE_WIDTHS = [1, 2, 4, 6]
const TEXT_FORMATS = [
  ['bold', 'Bold', Bold],
  ['italic', 'Italic', Italic],
  ['underline', 'Underline', Underline],
  ['highlight', 'Highlight', Highlighter],
] as const

function swatchStyle(color: string) {
  if (color !== 'transparent') return { backgroundColor: color }
  return {
    backgroundImage:
      'linear-gradient(45deg, #cbd5e1 25%, transparent 25%, transparent 75%, #cbd5e1 75%), linear-gradient(45deg, #cbd5e1 25%, #fff 25%, #fff 75%, #cbd5e1 75%)',
    backgroundSize: '8px 8px',
    backgroundPosition: '0 0, 4px 4px',
  }
}

function toHex(color: string) {
  if (/^#[0-9a-f]{6}$/i.test(color)) return color
  if (/^#[0-9a-f]{3}$/i.test(color)) {
    return (
      '#' +
      color
        .slice(1)
        .split('')
        .map((char) => char + char)
        .join('')
    )
  }
  return '#000000'
}

function ColorField({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: readonly string[]
  onChange: (color: string) => void
}) {
  return (
    <fieldset className="mt-3">
      <legend className="text-[11px] font-medium uppercase tracking-wide text-muted">
        {label}
      </legend>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        {options.map((color) => (
          <button
            key={color}
            type="button"
            aria-label={
              color === 'transparent' ? label + ': none' : label + ': ' + color
            }
            aria-pressed={value === color}
            onClick={() => onChange(color)}
            className={cn(
              'size-5 rounded-full border border-border outline-none focus-visible:ring-2 focus-visible:ring-ring',
              value === color &&
                'ring-2 ring-ring ring-offset-1 ring-offset-card',
            )}
            style={swatchStyle(color)}
          />
        ))}
        <label
          className="relative inline-flex size-5 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-border"
          title="Custom colour"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'conic-gradient(#ef4444, #eab308, #22c55e, #06b6d4, #6366f1, #d946ef, #ef4444)',
            }}
          />
          <input
            type="color"
            aria-label={label + ' custom colour'}
            value={toHex(value)}
            onChange={(event) => onChange(event.target.value)}
            className="size-6 cursor-pointer opacity-0"
          />
        </label>
      </div>
    </fieldset>
  )
}

export function PropertiesPanel({
  store,
  document,
  floatingHeader = false,
}: {
  store: ViewportStore
  document: DocumentAdapter
  floatingHeader?: boolean
}) {
  const elements = useSyncExternalStore(
    document.subscribe,
    document.getSnapshot,
  )
  const selectedIds = useStore(store, (state) => state.selectedIds)
  const defaults = useStore(store, (state) => state.defaults)
  const tool = useStore(store, (state) => state.tool)

  const selected = elements.filter((element) =>
    selectedIds.includes(element.id),
  )
  const primary: CanvasElement | undefined = selected[0]
  const style = primary?.style ?? defaults
  const textualOnly =
    selected.length > 0 && selected.every((element) => isTextual(element))
  const textSelection = selected.filter(isTextual)
  const textDefaults = !primary && (tool === 'text' || tool === 'sticky')
  const textStyle = textSelection[0]?.style ?? defaults
  const textOnly = textualOnly || textDefaults

  function applyStyle(patch: Partial<ElementStyle>, targets = selected) {
    const state = store.getState()
    if (selected.length === 0) {
      state.setDefaults({ ...state.defaults, ...patch })
      return
    }
    const entries: { id: string; patch: ElementPatch }[] = targets.map(
      (element) => {
        const next: ElementPatch = { style: patch }
        if (
          element.type === 'text' &&
          (patch.fontSize !== undefined ||
            patch.bold !== undefined ||
            patch.italic !== undefined)
        ) {
          next.height = textHeight(element.text, element.width, {
            ...element.style,
            ...patch,
          })
        }
        return { id: element.id, patch: next }
      },
    )
    document.updateElements(entries)
  }

  function applyTextStyle(patch: Partial<ElementStyle>) {
    applyStyle(patch, textSelection)
  }

  const selectedSet = new Set(selectedIds)
  const showFill = selected.length === 0 || !textualOnly
  const strokeLabel = textOnly ? 'Text colour' : 'Stroke'
  const single = selected.length === 1 ? selected[0] : undefined
  const layerIndex = single
    ? elements.findIndex((element) => element.id === single.id) + 1
    : 0
  const groupBounds = selected.length > 1 ? elementsBounds(selected) : null

  return (
    <aside
      aria-label="Properties"
      className={cn(
        'absolute right-3 z-10 w-52 overflow-y-auto rounded-xl border border-border p-3 shadow-sm sm:right-4 sm:w-56',
        floatingHeader
          ? 'top-22 max-h-[calc(100%-10rem)] bg-card/95 shadow-lg backdrop-blur sm:top-28 sm:max-h-[calc(100%-8rem)]'
          : 'top-22 max-h-[calc(100%-5.5rem)] bg-card sm:top-4',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold sm:text-sm">Properties</h2>
        {selected.length > 0 && (
          <span className="text-[11px] text-muted">
            {selected.length} selected
          </span>
        )}
      </div>
      <p className="mt-1 text-[11px] leading-relaxed text-muted">
        {selected.length === 0
          ? 'No element selected. Changes set defaults for new elements.'
          : primary?.type}
      </p>

      {showFill && (
        <ColorField
          label="Fill"
          value={style.fill}
          options={FILL_SWATCHES}
          onChange={(fill) => applyStyle({ fill })}
        />
      )}
      <ColorField
        label={strokeLabel}
        value={style.stroke}
        options={STROKE_SWATCHES}
        onChange={(stroke) => applyStyle({ stroke })}
      />

      {!textOnly && (
        <fieldset className="mt-3">
          <legend className="text-[11px] font-medium uppercase tracking-wide text-muted">
            Stroke width
          </legend>
          <div className="mt-1.5 flex gap-1">
            {STROKE_WIDTHS.map((strokeWidth) => (
              <button
                key={strokeWidth}
                type="button"
                aria-label={strokeWidth + ' pixels'}
                aria-pressed={style.strokeWidth === strokeWidth}
                onClick={() => applyStyle({ strokeWidth })}
                className={cn(
                  'flex min-h-8 flex-1 items-center justify-center rounded-md border border-border text-[11px] tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  style.strokeWidth === strokeWidth
                    ? 'bg-primary-soft font-semibold text-primary'
                    : 'text-muted hover:bg-secondary',
                )}
              >
                {strokeWidth}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      {(textSelection.length > 0 || textDefaults) && (
        <fieldset className="mt-3">
          <legend className="text-[11px] font-medium uppercase tracking-wide text-muted">
            Text formatting
          </legend>
          <div className="mt-1.5 flex gap-1">
            {TEXT_FORMATS.map(([key, label, Icon]) => {
              const enabled =
                textSelection.length > 0
                  ? textSelection.every((element) => element.style[key])
                  : textStyle[key]
              return (
                <button
                  key={key}
                  type="button"
                  title={label}
                  aria-label={label}
                  aria-pressed={enabled}
                  onMouseDown={(event) => {
                    if (
                      store.getState().editingId &&
                      event.currentTarget.ownerDocument.activeElement instanceof
                        HTMLTextAreaElement
                    ) {
                      event.preventDefault()
                    }
                  }}
                  onClick={() => applyTextStyle({ [key]: !enabled })}
                  className={cn(
                    'flex min-h-8 flex-1 items-center justify-center rounded-md border border-border outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    enabled
                      ? 'bg-primary-soft text-primary'
                      : 'text-muted hover:bg-secondary',
                  )}
                >
                  <Icon size={15} aria-hidden="true" />
                </button>
              )
            })}
          </div>
        </fieldset>
      )}

      <div className="mt-3">
        <label
          htmlFor="prop-opacity"
          className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wide text-muted"
        >
          Opacity
          <output className="tabular-nums text-foreground">
            {Math.round(style.opacity * 100)}%
          </output>
        </label>
        <input
          id="prop-opacity"
          type="range"
          min={10}
          max={100}
          step={10}
          value={Math.round(style.opacity * 100)}
          onChange={(event) =>
            applyStyle({ opacity: Number(event.target.value) / 100 })
          }
          className="mt-2 h-1.5 w-full cursor-pointer accent-[var(--primary)]"
        />
      </div>

      {(textSelection.length > 0 || textDefaults) && (
        <>
          <div className="mt-3 flex items-center justify-between gap-2">
            <label
              htmlFor="prop-font-size"
              className="text-[11px] font-medium uppercase tracking-wide text-muted"
            >
              Font size
            </label>
            <select
              id="prop-font-size"
              value={textStyle.fontSize}
              onChange={(event) =>
                applyTextStyle({ fontSize: Number(event.target.value) })
              }
              className="min-h-8 rounded-md border border-border bg-card px-1.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {FONT_SIZES.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </div>
          <div
            role="group"
            aria-label="Text alignment"
            className="mt-1.5 flex gap-1"
          >
            {(
              [
                ['left', AlignLeft],
                ['center', AlignCenter],
                ['right', AlignRight],
              ] as const
            ).map(([align, Icon]) => (
              <button
                key={align}
                type="button"
                aria-label={'Align ' + align}
                aria-pressed={textStyle.textAlign === align}
                onClick={() =>
                  applyTextStyle({ textAlign: align as TextAlign })
                }
                className={cn(
                  'flex min-h-8 flex-1 items-center justify-center rounded-md border border-border outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  textStyle.textAlign === align
                    ? 'bg-primary-soft text-primary'
                    : 'text-muted hover:bg-secondary',
                )}
              >
                <Icon size={14} aria-hidden="true" />
              </button>
            ))}
          </div>
        </>
      )}

      <div className="mt-3 flex flex-wrap gap-1 border-t border-border pt-3">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Bring forward"
          title="Bring forward (])"
          disabled={selected.length === 0}
          onClick={() => {
            const entries = bringForward(elements, selectedSet)
            if (entries)
              document.updateElements(
                entries.map(({ id, order }) => ({ id, patch: { order } })),
              )
          }}
        >
          <ArrowUp size={15} aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Send backward"
          title="Send backward ([)"
          disabled={selected.length === 0}
          onClick={() => {
            const entries = sendBackward(elements, selectedSet)
            if (entries)
              document.updateElements(
                entries.map(({ id, order }) => ({ id, patch: { order } })),
              )
          }}
        >
          <ArrowDown size={15} aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Group selection"
          title="Group (Ctrl+G)"
          disabled={selected.length < 2}
          onClick={() => {
            const entries = setGroup(elements, selectedSet, crypto.randomUUID())
            if (entries.length > 0)
              document.updateElements(
                entries.map(({ id, groupId }) => ({ id, patch: { groupId } })),
              )
          }}
        >
          <Group size={15} aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Ungroup selection"
          title="Ungroup (Ctrl+Shift+G)"
          disabled={!selected.some((element) => element.groupId)}
          onClick={() => {
            const entries = setGroup(elements, selectedSet, null)
            if (entries.length > 0)
              document.updateElements(
                entries.map(({ id, groupId }) => ({ id, patch: { groupId } })),
              )
          }}
        >
          <Ungroup size={15} aria-hidden="true" />
        </Button>
      </div>

      {(single || groupBounds) && (
        <dl className="mt-3 grid grid-cols-2 gap-x-2 gap-y-1 border-t border-border pt-3 text-[11px] tabular-nums">
          {single ? (
            <>
              <Metric label="X" value={single.x} field="x" />
              <Metric label="Y" value={single.y} field="y" />
              <Metric label="W" value={single.width} field="width" />
              <Metric label="H" value={single.height} field="height" />
              <Metric
                label="Rotate"
                value={(single.rotation * 180) / Math.PI}
                field="rotation"
                suffix="°"
              />
              <Metric
                label="Layer"
                value={layerIndex}
                field="layer"
                suffix={' of ' + elements.length}
              />
            </>
          ) : groupBounds ? (
            <>
              <Metric label="X" value={groupBounds.x} field="x" />
              <Metric label="Y" value={groupBounds.y} field="y" />
              <Metric label="W" value={groupBounds.width} field="width" />
              <Metric label="H" value={groupBounds.height} field="height" />
            </>
          ) : null}
        </dl>
      )}
    </aside>
  )
}

function Metric({
  label,
  value,
  field,
  suffix = '',
}: {
  label: string
  value: number
  field: string
  suffix?: string
}) {
  return (
    <div className="flex items-center justify-between gap-1">
      <dt className="text-muted">{label}</dt>
      <dd data-metric={field}>
        {Math.round(value)}
        {suffix}
      </dd>
    </div>
  )
}
