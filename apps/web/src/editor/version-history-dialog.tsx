import { useEffect, useRef, useState } from 'react'
import type { BoardVersionSummary, VersionKind } from '@wedraw/shared'
import { Check, History, RotateCcw, Save, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { ErrorState } from '@/components/ui/error-state'
import { Skeleton } from '@/components/ui/skeleton'
import { useToast } from '@/components/ui/toast'
import { errorMessage } from '@/lib/api'
import { fullDate, relativeTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import {
  useBoardVersions,
  useBoardVersionState,
  useCreateBoardVersion,
  useRestoreBoardVersion,
} from '@/lib/versions'
import { CanvasViewport } from './canvas/canvas-viewport'
import {
  createDocumentFromUpdate,
  type DocumentAdapter,
} from './canvas/document-adapter'
import type { Doc } from 'yjs'

const KIND_LABEL: Record<VersionKind, string> = {
  MANUAL: 'Named',
  AUTOMATIC: 'Auto',
  RESTORE: 'Restored',
  BACKUP: 'Backup',
}

function versionTitle(version: BoardVersionSummary) {
  if (version.label) return version.label
  if (version.kind === 'AUTOMATIC') return 'Automatic checkpoint'
  if (version.kind === 'BACKUP') return 'Backup before restore'
  if (version.kind === 'RESTORE') return 'Restored version'
  return 'Saved version'
}

function destroyPreview(
  preview: { doc: Doc; document: DocumentAdapter } | null,
) {
  if (!preview) return
  preview.document.destroy()
  preview.doc.destroy()
}

export function VersionHistoryDialog({
  open,
  onClose,
  boardId,
  canEdit,
  canRestore,
}: {
  open: boolean
  onClose: () => void
  boardId: string
  canEdit: boolean
  canRestore: boolean
}) {
  const { showToast } = useToast()
  const versions = useBoardVersions(boardId, open)
  const items = versions.data?.data.items
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [label, setLabel] = useState('')
  const [createError, setCreateError] = useState<string | null>(null)
  const [restoreError, setRestoreError] = useState<string | null>(null)
  const [restoreTarget, setRestoreTarget] =
    useState<BoardVersionSummary | null>(null)
  const createVersion = useCreateBoardVersion(boardId)
  const restoreVersion = useRestoreBoardVersion(boardId)
  const state = useBoardVersionState(boardId, selectedId, open)
  const previewRef = useRef<{ doc: Doc; document: DocumentAdapter } | null>(
    null,
  )
  const [preview, setPreview] = useState<{
    versionId: string
    document: DocumentAdapter
    count: number
  } | null>(null)
  const [previewError, setPreviewError] = useState<string | null>(null)

  useEffect(() => {
    if (!open || !items) return
    setSelectedId((current) => {
      if (current && items.some((version) => version.id === current))
        return current
      return (
        items.find((version) => version.isCurrent)?.id ?? items[0]?.id ?? null
      )
    })
  }, [open, items])

  useEffect(() => {
    if (open) return
    destroyPreview(previewRef.current)
    previewRef.current = null
    setPreview(null)
    setPreviewError(null)
    setRestoreTarget(null)
    setRestoreError(null)
    setCreateError(null)
  }, [open])

  useEffect(() => {
    if (!open || !selectedId || !state.data) return
    try {
      const next = createDocumentFromUpdate(state.data)
      destroyPreview(previewRef.current)
      previewRef.current = next
      setPreview({
        versionId: selectedId,
        document: next.document,
        count: next.document.getSnapshot().length,
      })
      setPreviewError(null)
    } catch {
      setPreviewError('This version preview could not be loaded.')
    }
  }, [open, selectedId, state.data])

  useEffect(
    () => () => {
      destroyPreview(previewRef.current)
      previewRef.current = null
    },
    [],
  )

  const selected = items?.find((version) => version.id === selectedId) ?? null
  const activePreview =
    preview && preview.versionId === selectedId ? preview : null

  function saveVersion() {
    const trimmed = label.trim()
    if (!trimmed || createVersion.isPending) return
    setCreateError(null)
    createVersion.mutate(
      { label: trimmed },
      {
        onSuccess: (response) => {
          setLabel('')
          setSelectedId(response.data.id)
          showToast('Version saved')
        },
        onError: (failure) => setCreateError(errorMessage(failure)),
      },
    )
  }

  function confirmRestore() {
    if (!restoreTarget || restoreVersion.isPending) return
    setRestoreError(null)
    restoreVersion.mutate(restoreTarget.id, {
      onSuccess: () => {
        showToast('Board restored, reloading…')
        setTimeout(() => window.location.reload(), 200)
      },
      onError: (failure) => setRestoreError(errorMessage(failure)),
    })
  }

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!restoreVersion.isPending) onClose()
      }}
      title="Version history"
      description="Preview saved checkpoints and restore an earlier drawing."
      className="max-w-5xl"
      footer={<Button onClick={onClose}>Close</Button>}
    >
      <div className="grid gap-4 md:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]">
        <div className="space-y-3">
          {canEdit && (
            <div className="rounded-xl border border-border bg-secondary/25 p-3">
              <label
                htmlFor="version-label"
                className="text-xs font-semibold uppercase tracking-wide text-muted"
              >
                Save current version
              </label>
              <div className="mt-2 flex gap-1.5">
                <input
                  id="version-label"
                  value={label}
                  onChange={(event) => setLabel(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') saveVersion()
                  }}
                  maxLength={160}
                  placeholder="Name this version…"
                  disabled={createVersion.isPending}
                  className="min-w-0 flex-1 rounded-lg border border-border bg-background px-2.5 py-2 text-sm outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-ring"
                />
                <Button
                  size="icon-sm"
                  aria-label="Save named version"
                  title="Save named version"
                  disabled={!label.trim() || createVersion.isPending}
                  onClick={saveVersion}
                >
                  <Save size={15} aria-hidden="true" />
                </Button>
              </div>
              {createError && (
                <p role="alert" className="mt-1.5 text-xs text-danger">
                  {createError}
                </p>
              )}
            </div>
          )}

          <div className="rounded-xl border border-border">
            <div className="flex items-center gap-2 border-b border-border px-3 py-2">
              <History size={14} aria-hidden="true" className="text-muted" />
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
                Timeline
              </h3>
            </div>
            {versions.isPending ? (
              <div className="space-y-2 p-3" aria-label="Loading versions">
                <Skeleton className="h-14 rounded-lg" />
                <Skeleton className="h-14 rounded-lg" />
                <Skeleton className="h-14 rounded-lg" />
              </div>
            ) : versions.isError ? (
              <div className="p-3">
                <ErrorState
                  message={errorMessage(versions.error)}
                  onRetry={() => void versions.refetch()}
                />
              </div>
            ) : !items || items.length === 0 ? (
              <p className="p-4 text-sm leading-relaxed text-muted">
                No saved versions yet. Save a named version now, or wait for an
                automatic checkpoint after editing.
              </p>
            ) : (
              <ul className="max-h-72 list-none space-y-1 overflow-y-auto p-1.5">
                {items.map((version) => {
                  const active = version.id === selectedId
                  return (
                    <li key={version.id}>
                      <button
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          setSelectedId(version.id)
                          setRestoreTarget(null)
                          setRestoreError(null)
                          setPreviewError(null)
                        }}
                        className={cn(
                          'w-full rounded-lg px-2.5 py-2 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                          active
                            ? 'bg-primary/10 ring-1 ring-primary/30'
                            : 'hover:bg-secondary',
                        )}
                      >
                        <span className="flex items-center gap-1.5">
                          <span className="min-w-0 flex-1 truncate text-sm font-medium">
                            {versionTitle(version)}
                          </span>
                          {version.isCurrent && (
                            <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-success/10 px-1.5 py-0.5 text-[10px] font-medium text-success">
                              <Check size={10} aria-hidden="true" />
                              Current
                            </span>
                          )}
                        </span>
                        <span className="mt-1 flex items-center gap-1.5 text-[11px] text-muted">
                          <span className="shrink-0 rounded bg-secondary px-1 py-0.5">
                            {KIND_LABEL[version.kind]}
                          </span>
                          <span className="min-w-0 truncate">
                            {version.creator.name} ·{' '}
                            <time
                              dateTime={version.createdAt}
                              title={fullDate(version.createdAt)}
                            >
                              {relativeTime(version.createdAt)}
                            </time>
                          </span>
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </div>

        <div className="min-w-0 space-y-3">
          {selected ? (
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="truncate text-sm font-semibold">
                  {versionTitle(selected)}
                </h3>
                <p className="mt-0.5 text-xs text-muted">
                  {selected.creator.name} · {fullDate(selected.createdAt)} ·{' '}
                  {KIND_LABEL[selected.kind]}
                </p>
              </div>
              {canRestore && !selected.isCurrent && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={restoreVersion.isPending}
                  onClick={() => {
                    setRestoreTarget(selected)
                    setRestoreError(null)
                  }}
                >
                  <RotateCcw size={14} aria-hidden="true" />
                  Restore version
                </Button>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted">
              Select a version to preview it.
            </p>
          )}

          {restoreTarget && (
            <div
              role="alert"
              className="rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm"
            >
              <p className="flex items-start gap-2">
                <TriangleAlert
                  size={16}
                  aria-hidden="true"
                  className="mt-0.5 shrink-0 text-warning"
                />
                <span>
                  Restore “{versionTitle(restoreTarget)}”? Your current drawing
                  will be saved as a backup version first. Connected
                  collaborators will be asked to reload.
                </span>
              </p>
              {restoreError && (
                <p role="alert" className="mt-2 text-xs text-danger">
                  {restoreError}
                </p>
              )}
              <div className="mt-3 flex justify-end gap-1.5">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={restoreVersion.isPending}
                  onClick={() => {
                    setRestoreTarget(null)
                    setRestoreError(null)
                  }}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  disabled={restoreVersion.isPending}
                  onClick={confirmRestore}
                >
                  {restoreVersion.isPending
                    ? 'Restoring…'
                    : 'Restore this version'}
                </Button>
              </div>
            </div>
          )}

          <div className="relative flex h-[340px] flex-col overflow-hidden rounded-xl border border-border bg-background sm:h-[420px]">
            {!selectedId ? (
              <div className="grid flex-1 place-content-center gap-2 p-6 text-center">
                <History
                  size={22}
                  aria-hidden="true"
                  className="mx-auto text-muted"
                />
                <p className="text-sm text-muted">
                  {items && items.length > 0
                    ? 'Choose a version from the timeline.'
                    : 'Saved versions will appear here.'}
                </p>
              </div>
            ) : state.isPending ? (
              <div
                className="flex flex-1 items-center justify-center p-6"
                aria-label="Loading version preview"
              >
                <Skeleton className="h-full w-full rounded-lg" />
              </div>
            ) : state.isError || previewError ? (
              <div className="flex flex-1 items-center justify-center p-4">
                <ErrorState
                  message={previewError ?? errorMessage(state.error)}
                  onRetry={() => void state.refetch()}
                />
              </div>
            ) : activePreview ? (
              <>
                <CanvasViewport
                  key={activePreview.versionId}
                  document={activePreview.document}
                  readOnly
                  peers={[]}
                  onCursor={() => undefined}
                  gridVisible={false}
                />
                <span className="pointer-events-none absolute left-3 top-3 z-10 rounded-full border border-border bg-card/95 px-2.5 py-1 text-[11px] font-medium text-muted shadow-sm backdrop-blur">
                  Read-only preview · {activePreview.count} element
                  {activePreview.count === 1 ? '' : 's'}
                </span>
              </>
            ) : (
              <Skeleton className="m-4 flex-1 rounded-lg" />
            )}
          </div>

          {!canEdit && (
            <p className="text-xs text-muted">
              Viewing version history is read-only for your role.
            </p>
          )}
          {canEdit && !canRestore && (
            <p className="text-xs text-muted">
              Only the board owner can restore an earlier version.
            </p>
          )}
        </div>
      </div>
    </Dialog>
  )
}
