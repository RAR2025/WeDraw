import { useEffect, useRef, useState, type FormEvent } from 'react'
import { updateBoardRequestSchema, type BoardSummary } from '@collabdraw/shared'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useToast } from '@/components/ui/toast'
import { errorMessage } from '@/lib/api'
import { useDeleteBoard, useRenameBoard } from '@/lib/boards'

export function RenameBoardDialog({
  board,
  onClose,
}: {
  board: BoardSummary | null
  onClose: () => void
}) {
  const [title, setTitle] = useState('')
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const rename = useRenameBoard()
  const { showToast } = useToast()

  useEffect(() => {
    if (!board) return
    setTitle(board.title)
    setError('')
    const frame = requestAnimationFrame(() => {
      inputRef.current?.focus()
      inputRef.current?.select()
    })
    return () => cancelAnimationFrame(frame)
  }, [board])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!board) return
    const parsed = updateBoardRequestSchema.safeParse({ title })
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Give the board a name.')
      return
    }
    rename.mutate(
      { boardId: board.id, title: parsed.data.title },
      {
        onSuccess: () => {
          onClose()
          showToast('Board renamed')
        },
        onError: (failure) => setError(errorMessage(failure)),
      },
    )
  }

  return (
    <Dialog
      open={Boolean(board)}
      onClose={onClose}
      title="Rename board"
      description="Choose a name that helps your team find this board."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="rename-board-form"
            disabled={rename.isPending}
          >
            {rename.isPending ? 'Saving…' : 'Save name'}
          </Button>
        </>
      }
    >
      <form id="rename-board-form" onSubmit={submit} className="space-y-4">
        <div className="space-y-2">
          <label htmlFor="rename-title" className="block text-sm font-medium">
            Board name
          </label>
          <Input
            ref={inputRef}
            id="rename-title"
            value={title}
            maxLength={160}
            onChange={(event) => setTitle(event.target.value)}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'rename-title-error' : undefined}
          />
        </div>
        {error && (
          <p
            id="rename-title-error"
            role="alert"
            className="text-sm text-danger"
          >
            {error}
          </p>
        )}
      </form>
    </Dialog>
  )
}

export function DeleteBoardDialog({
  board,
  onClose,
}: {
  board: BoardSummary | null
  onClose: () => void
}) {
  const remove = useDeleteBoard()
  const { showToast } = useToast()

  return (
    <Dialog
      open={Boolean(board)}
      onClose={onClose}
      title="Move board to trash?"
      description="You can restore it from Trash within 30 days."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="danger"
            disabled={remove.isPending}
            onClick={() => {
              if (!board) return
              remove.mutate(board.id, {
                onSuccess: () => {
                  onClose()
                  showToast('Board moved to trash')
                },
                onError: (error) => showToast(errorMessage(error), 'error'),
              })
            }}
          >
            {remove.isPending ? 'Moving…' : 'Move to trash'}
          </Button>
        </>
      }
    >
      <p className="text-sm leading-relaxed text-muted">
        <span className="font-medium text-foreground">“{board?.title}”</span>{' '}
        will disappear from your dashboard. You can restore it within 30 days
        before it expires.
      </p>
    </Dialog>
  )
}
