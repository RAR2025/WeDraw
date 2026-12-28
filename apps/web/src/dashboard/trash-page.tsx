import { TRASH_RETENTION_MS, type BoardSummary } from '@wedraw/shared'
import { MoreHorizontal, RotateCcw, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { BoardGridSkeleton, BoardPreview } from '@/components/boards/board-card'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { Menu } from '@/components/ui/menu'
import { useToast } from '@/components/ui/toast'
import { errorMessage } from '@/lib/api'
import {
  useBoards,
  usePermanentDeleteBoards,
  useRestoreBoard,
} from '@/lib/boards'
import { fullDate } from '@/lib/format'

export function TrashPage() {
  const [page, setPage] = useState(1)
  const [selecting, setSelecting] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [confirmation, setConfirmation] = useState<BoardSummary[]>([])
  const trash = useBoards({
    filter: 'trash',
    page,
    pageSize: 50,
    sort: 'updatedAt',
    order: 'desc',
  })
  const restore = useRestoreBoard()
  const permanentDelete = usePermanentDeleteBoards()
  const { showToast } = useToast()
  const items = trash.data?.data.items ?? []
  const selected = items.filter((board) => selectedIds.has(board.id))
  const busy =
    trash.isPlaceholderData || restore.isPending || permanentDelete.isPending

  function goToPage(next: number) {
    setSelecting(false)
    setSelectedIds(new Set())
    setPage(next)
  }

  function restoreBoard(boardId: string) {
    restore.mutate(boardId, {
      onSuccess: () => {
        omitSelection([boardId])
        if (items.length === 1) goToPage(Math.max(1, page - 1))
        showToast('Board restored')
      },
      onError: (error) => {
        showToast(errorMessage(error), 'error')
        void trash.refetch()
      },
    })
  }

  function omitSelection(ids: string[]) {
    setSelectedIds((previous) => {
      const next = new Set(previous)
      for (const id of ids) next.delete(id)
      return next
    })
  }

  function removeConfirmed() {
    if (confirmation.length === 0) return
    const ids = confirmation.map((board) => board.id)
    permanentDelete.mutate(ids, {
      onSuccess: () => {
        setConfirmation([])
        omitSelection(ids)
        if (items.every((board) => ids.includes(board.id)))
          goToPage(Math.max(1, page - 1))
        showToast(
          ids.length === 1
            ? 'Board permanently deleted'
            : 'Boards permanently deleted',
        )
      },
      onError: (error) => {
        setConfirmation([])
        showToast(errorMessage(error), 'error')
        void trash.refetch()
      },
    })
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <div className="flex items-start gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-secondary text-muted">
          <Trash2 size={20} aria-hidden="true" />
        </span>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Trash
          </h1>
          <p className="mt-1 text-sm text-muted">
            Restore deleted boards within 30 days. Boards still in Trash after
            30 days are permanently deleted.
          </p>
        </div>
      </div>

      <div
        role="group"
        aria-label="Trash actions"
        className="mt-6 flex flex-wrap items-center gap-3"
      >
        <Button
          variant="outline"
          size="sm"
          disabled={busy || (!selecting && items.length === 0)}
          onClick={() => {
            setSelecting(!selecting)
            setSelectedIds(
              selecting ? new Set() : new Set(items.map((board) => board.id)),
            )
          }}
        >
          {selecting ? 'Clear selection' : 'Select all'}
        </Button>
        <Button
          variant="danger"
          size="sm"
          disabled={busy || selected.length === 0}
          onClick={() => setConfirmation(selected)}
        >
          Delete {selected.length > 0 && `(${selected.length})`}
        </Button>
      </div>

      <div className="mt-4">
        {trash.isPending ? (
          <BoardGridSkeleton />
        ) : trash.isError ? (
          <ErrorState
            message={errorMessage(trash.error)}
            onRetry={() => void trash.refetch()}
          />
        ) : items.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {items.map((board) => {
              const SelectionLabel = selecting ? 'label' : 'div'
              const restoring =
                restore.isPending && restore.variables === board.id
              const expiry = board.deletedAt
                ? Date.parse(board.deletedAt) + TRASH_RETENTION_MS
                : null
              return (
                <article
                  key={board.id}
                  className="overflow-hidden rounded-xl border border-border bg-card"
                >
                  <div className="opacity-80">
                    <BoardPreview
                      id={board.id}
                      disabled
                      alt={board.title + ' preview'}
                    />
                  </div>
                  <div className="space-y-3 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <SelectionLabel className="flex min-w-0 items-center gap-2.5">
                        {selecting && (
                          <input
                            type="checkbox"
                            aria-label={'Select ' + board.title}
                            className="size-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                            disabled={busy}
                            checked={selectedIds.has(board.id)}
                            onChange={(event) => {
                              const checked = event.currentTarget.checked
                              setSelectedIds((previous) => {
                                const next = new Set(previous)
                                if (checked) next.add(board.id)
                                else next.delete(board.id)
                                return next
                              })
                            }}
                          />
                        )}
                        <span className="truncate text-sm font-medium">
                          {board.title}
                        </span>
                      </SelectionLabel>
                      <Menu
                        label={'Actions for ' + board.title}
                        disabled={busy}
                        trigger={
                          <MoreHorizontal size={17} aria-hidden="true" />
                        }
                        triggerClassName="flex size-8 items-center justify-center rounded-lg text-muted outline-none hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-55"
                        items={[
                          {
                            label: restoring ? 'Restoring…' : 'Restore board',
                            icon: RotateCcw,
                            disabled:
                              busy || (expiry !== null && expiry <= Date.now()),
                            onSelect: () => restoreBoard(board.id),
                          },
                          {
                            label: 'Permanently delete',
                            icon: Trash2,
                            tone: 'danger',
                            disabled: busy,
                            onSelect: () => setConfirmation([board]),
                          },
                        ]}
                      />
                    </div>
                    {expiry !== null && (
                      <p className="text-xs text-muted">
                        {expiry <= Date.now()
                          ? 'Expired, awaiting cleanup'
                          : 'Expires ' +
                            fullDate(new Date(expiry).toISOString())}
                      </p>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
        ) : (
          <EmptyState
            icon={Trash2}
            title="Trash is empty"
            description="Boards you move to Trash will appear here for 30 days."
          />
        )}
        {!trash.isPending &&
          !trash.isError &&
          (page > 1 || (trash.data?.data.totalPages ?? 0) > page) && (
            <nav
              aria-label="Trash pages"
              className="mt-5 flex items-center justify-end gap-2"
            >
              <Button
                variant="outline"
                size="sm"
                disabled={busy || page === 1}
                onClick={() => goToPage(page - 1)}
              >
                Previous
              </Button>
              <span className="text-sm text-muted">Page {page}</span>
              <Button
                variant="outline"
                size="sm"
                disabled={busy || page >= (trash.data?.data.totalPages ?? 0)}
                onClick={() => goToPage(page + 1)}
              >
                Next
              </Button>
            </nav>
          )}
      </div>

      <Dialog
        open={confirmation.length > 0}
        onClose={() => {
          if (!permanentDelete.isPending) setConfirmation([])
        }}
        title={
          confirmation.length === 1
            ? 'Permanently delete this board?'
            : 'Permanently delete these boards?'
        }
        description="This action cannot be undone."
        footer={
          <>
            <Button
              variant="outline"
              disabled={permanentDelete.isPending}
              onClick={() => setConfirmation([])}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={permanentDelete.isPending || confirmation.length === 0}
              onClick={removeConfirmed}
            >
              {permanentDelete.isPending ? 'Deleting…' : 'Permanently delete'}
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">
          {confirmation.length === 1
            ? confirmation[0]?.title
            : `${confirmation.length} boards selected`}
        </p>
      </Dialog>
    </div>
  )
}
