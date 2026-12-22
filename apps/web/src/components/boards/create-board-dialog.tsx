import { useEffect, useRef, useState, type FormEvent } from 'react'
import { createBoardRequestSchema } from '@collabdraw/shared'
import { useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useToast } from '@/components/ui/toast'
import { errorMessage } from '@/lib/api'
import { useCreateBoard } from '@/lib/boards'

export function CreateBoardDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [title, setTitle] = useState('')
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()
  const create = useCreateBoard()
  const { showToast } = useToast()

  useEffect(() => {
    if (!open) {
      setTitle('')
      setError('')
      return
    }
    const frame = requestAnimationFrame(() => inputRef.current?.focus())
    return () => cancelAnimationFrame(frame)
  }, [open])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const parsed = createBoardRequestSchema.safeParse({ title })
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Give the board a name.')
      return
    }
    setError('')
    create.mutate(parsed.data, {
      onSuccess: ({ data }) => {
        onOpenChange(false)
        showToast('Board created')
        void navigate('/board/' + data.id)
      },
      onError: (failure) => setError(errorMessage(failure)),
    })
  }

  return (
    <Dialog
      open={open}
      onClose={() => onOpenChange(false)}
      title="Create a board"
      description="Name your whiteboard now. You can rename it later."
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="create-board-form"
            disabled={create.isPending}
          >
            {create.isPending ? 'Creating…' : 'Create board'}
          </Button>
        </>
      }
    >
      <form id="create-board-form" onSubmit={submit} className="space-y-4">
        <div className="space-y-2">
          <label htmlFor="board-title" className="block text-sm font-medium">
            Board name
          </label>
          <Input
            ref={inputRef}
            id="board-title"
            name="title"
            placeholder="e.g. Q3 planning"
            value={title}
            maxLength={160}
            onChange={(event) => setTitle(event.target.value)}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'board-title-error' : undefined}
          />
        </div>
        {error && (
          <p
            id="board-title-error"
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
