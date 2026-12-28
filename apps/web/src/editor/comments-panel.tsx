import { useEffect, useState, useSyncExternalStore } from 'react'
import {
  Check,
  MapPin,
  MapPinPlus,
  MessageSquare,
  Reply,
  RotateCcw,
  Send,
  TriangleAlert,
  X,
} from 'lucide-react'
import type { CommentThread } from '@wedraw/shared'
import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/ui/error-state'
import { Skeleton } from '@/components/ui/skeleton'
import { errorMessage } from '@/lib/api'
import {
  useBoardComments,
  useCreateComment,
  useCreateReply,
  useSetCommentResolved,
} from '@/lib/comments'
import { fullDate, relativeTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { CanvasElement, ElementType } from './canvas/element-model'
import type { DocumentAdapter } from './canvas/document-adapter'

export type CommentPinDraft = {
  elementId: string | null
  elementType: ElementType | null
  x: number
  y: number
}

const ELEMENT_LABELS: Record<ElementType, string> = {
  rectangle: 'rectangle',
  ellipse: 'ellipse',
  diamond: 'diamond',
  line: 'line',
  arrow: 'arrow',
  freehand: 'freehand drawing',
  text: 'text',
  sticky: 'sticky note',
}

function anchorContext(
  thread: Pick<CommentThread, 'elementId' | 'anchorX' | 'anchorY'>,
  elements: readonly CanvasElement[],
) {
  if (thread.elementId) {
    const element = elements.find((item) => item.id === thread.elementId)
    if (!element) {
      return {
        label: 'Anchored to a deleted element',
        missing: true,
      }
    }
    return {
      label: 'Pinned to ' + ELEMENT_LABELS[element.type],
      missing: false,
    }
  }
  return {
    label:
      thread.anchorX !== null && thread.anchorY !== null
        ? 'Pinned to canvas'
        : 'Pinned to canvas',
    missing: false,
  }
}

function CommentAvatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="flex size-6 shrink-0 items-center justify-center rounded-full bg-secondary text-[10px] font-semibold uppercase text-muted"
    >
      {name.trim().slice(0, 1) || '?'}
    </span>
  )
}

function CommentBody({ thread }: { thread: CommentThread }) {
  return (
    <div className="flex items-start gap-2">
      <CommentAvatar name={thread.author.name} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-xs font-semibold">{thread.author.name}</span>
          <time
            dateTime={thread.createdAt}
            title={fullDate(thread.createdAt)}
            className="text-[11px] text-muted"
          >
            {relativeTime(thread.createdAt)}
          </time>
        </div>
        <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed">
          {thread.body}
        </p>
      </div>
    </div>
  )
}

function ThreadCard({
  thread,
  elements,
  canEdit,
  selected,
  onSelect,
}: {
  thread: CommentThread
  elements: readonly CanvasElement[]
  canEdit: boolean
  selected: boolean
  onSelect: () => void
}) {
  const context = anchorContext(thread, elements)
  const createReply = useCreateReply(thread.boardId, thread.id)
  const setResolved = useSetCommentResolved(thread.boardId)
  const [replying, setReplying] = useState(false)
  const [replyBody, setReplyBody] = useState('')
  const [error, setError] = useState<string | null>(null)
  const resolved = thread.resolvedAt !== null
  const busy =
    setResolved.isPending && setResolved.variables?.commentId === thread.id

  function submitReply() {
    const body = replyBody.trim()
    if (!body || createReply.isPending) return
    setError(null)
    createReply.mutate(
      { body },
      {
        onSuccess: () => {
          setReplyBody('')
          setReplying(false)
        },
        onError: (failure) => setError(errorMessage(failure)),
      },
    )
  }

  return (
    <article
      data-comment-id={thread.id}
      data-selected={selected ? 'true' : undefined}
      onClick={onSelect}
      className={cn(
        'cursor-pointer rounded-xl border border-border bg-card p-3 text-card-foreground shadow-sm transition-colors',
        selected && 'border-primary/60 ring-2 ring-primary/25',
        resolved && 'bg-card/70',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span
          className={cn(
            'inline-flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-0.5 text-[11px]',
            context.missing
              ? 'bg-danger/10 text-danger'
              : 'bg-secondary text-muted',
          )}
          title={context.label}
        >
          {context.missing ? (
            <TriangleAlert size={12} aria-hidden="true" className="shrink-0" />
          ) : (
            <MapPin size={12} aria-hidden="true" className="shrink-0" />
          )}
          <span className="truncate">{context.label}</span>
        </span>
        {resolved && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-success/10 px-1.5 py-0.5 text-[11px] text-success">
            <Check size={11} aria-hidden="true" /> Resolved
          </span>
        )}
      </div>

      <div className="mt-2.5">
        <CommentBody thread={thread} />
      </div>

      {thread.replies.length > 0 && (
        <ul className="mt-3 list-none space-y-2.5 border-l-2 border-border pl-3">
          {thread.replies.map((reply) => (
            <li key={reply.id}>
              <CommentBody thread={{ ...thread, ...reply, replies: [] }} />
            </li>
          ))}
        </ul>
      )}

      {error && (
        <p role="alert" className="mt-2 text-xs text-danger">
          {error}
        </p>
      )}

      {canEdit && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {!resolved && (
            <Button
              variant="ghost"
              size="sm"
              onClick={(event) => {
                event.stopPropagation()
                setReplying((current) => !current)
              }}
              aria-expanded={replying}
            >
              <Reply size={14} aria-hidden="true" />
              Reply
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={(event) => {
              event.stopPropagation()
              setError(null)
              setResolved.mutate(
                { commentId: thread.id, resolved: !resolved },
                {
                  onError: (failure) => setError(errorMessage(failure)),
                },
              )
            }}
          >
            {resolved ? (
              <>
                <RotateCcw size={14} aria-hidden="true" />
                Reopen
              </>
            ) : (
              <>
                <Check size={14} aria-hidden="true" />
                Resolve
              </>
            )}
          </Button>
        </div>
      )}

      {canEdit && replying && !resolved && (
        <div
          className="mt-2 space-y-2"
          onClick={(event) => event.stopPropagation()}
        >
          <textarea
            value={replyBody}
            onChange={(event) => setReplyBody(event.target.value)}
            aria-label={'Reply to ' + thread.author.name}
            placeholder="Write a reply…"
            maxLength={4000}
            rows={2}
            className="w-full resize-y rounded-lg border border-border bg-background px-2.5 py-2 text-sm outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-ring"
          />
          <div className="flex justify-end gap-1.5">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setReplying(false)
                setReplyBody('')
              }}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={!replyBody.trim() || createReply.isPending}
              onClick={submitReply}
            >
              <Send size={13} aria-hidden="true" />
              {createReply.isPending ? 'Sending…' : 'Send reply'}
            </Button>
          </div>
        </div>
      )}
    </article>
  )
}

export function CommentsPanel({
  boardId,
  canEdit,
  document,
  selectedCommentId,
  onSelectComment,
  placing,
  onStartPlacing,
  onCancelPlacing,
  pendingPin,
  onCreated,
  onDiscardPending,
  onClose,
}: {
  boardId: string
  canEdit: boolean
  document: DocumentAdapter
  selectedCommentId: string | null
  onSelectComment: (id: string) => void
  placing: boolean
  onStartPlacing: () => void
  onCancelPlacing: () => void
  pendingPin: CommentPinDraft | null
  onCreated: (id: string) => void
  onDiscardPending: () => void
  onClose: () => void
}) {
  const comments = useBoardComments(boardId)
  const createComment = useCreateComment(boardId)
  const elements = useSyncExternalStore(
    document.subscribe,
    document.getSnapshot,
  )
  const [filter, setFilter] = useState<'open' | 'resolved'>('open')
  const [body, setBody] = useState('')
  const [error, setError] = useState<string | null>(null)

  const threads = comments.data?.data.items ?? []
  const openThreads = threads.filter((thread) => thread.resolvedAt === null)
  const resolvedThreads = threads.filter((thread) => thread.resolvedAt !== null)
  const visible = filter === 'open' ? openThreads : resolvedThreads

  useEffect(() => {
    if (!pendingPin) return
    setFilter('open')
    setError(null)
  }, [pendingPin])

  function submitComment() {
    if (!pendingPin) return
    const trimmed = body.trim()
    if (!trimmed || createComment.isPending) return
    setError(null)
    createComment.mutate(
      {
        body: trimmed,
        elementId: pendingPin.elementId,
        anchorX: pendingPin.x,
        anchorY: pendingPin.y,
      },
      {
        onSuccess: (response) => {
          setBody('')
          setFilter('open')
          onCreated(response.data.id)
        },
        onError: (failure) => setError(errorMessage(failure)),
      },
    )
  }

  const pinContext = pendingPin
    ? pendingPin.elementId && pendingPin.elementType
      ? 'New comment on ' + ELEMENT_LABELS[pendingPin.elementType]
      : 'New comment at canvas position'
    : ''

  return (
    <aside
      aria-label="Comments"
      className="absolute inset-y-0 right-0 z-30 flex w-full max-w-sm flex-col border-l border-border bg-card shadow-2xl shadow-black/20 sm:static sm:z-auto sm:w-80 sm:max-w-none sm:shrink-0 sm:shadow-none lg:w-96"
    >
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border px-3">
        <MessageSquare size={16} aria-hidden="true" className="text-muted" />
        <h2 className="text-sm font-semibold">Comments</h2>
        <button
          type="button"
          aria-label="Close comments"
          onClick={onClose}
          className="ml-auto flex size-8 items-center justify-center rounded-lg text-muted outline-none transition-colors hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </header>

      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-3 py-2.5">
        <div
          className="flex rounded-lg bg-secondary p-0.5"
          role="group"
          aria-label="Filter comments"
        >
          <button
            type="button"
            aria-pressed={filter === 'open'}
            onClick={() => setFilter('open')}
            className={cn(
              'rounded-md px-2.5 py-1 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
              filter === 'open'
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted hover:text-foreground',
            )}
          >
            Open {openThreads.length}
          </button>
          <button
            type="button"
            aria-pressed={filter === 'resolved'}
            onClick={() => setFilter('resolved')}
            className={cn(
              'rounded-md px-2.5 py-1 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
              filter === 'resolved'
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted hover:text-foreground',
            )}
          >
            Resolved {resolvedThreads.length}
          </button>
        </div>
        {canEdit && !placing && !pendingPin && (
          <Button
            size="sm"
            variant="outline"
            className="ml-auto"
            onClick={onStartPlacing}
          >
            <MapPinPlus size={14} aria-hidden="true" />
            Add comment
          </Button>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {canEdit && (placing || pendingPin) && (
          <div className="border-b border-border bg-secondary/35 p-3">
            {placing && !pendingPin && (
              <div className="rounded-lg border border-dashed border-primary/40 bg-card p-3 text-sm">
                <p className="font-medium">Choose a pin location</p>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  Click an element or an empty spot on the canvas to anchor your
                  comment. Press Esc to cancel.
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-2.5"
                  onClick={onCancelPlacing}
                >
                  Cancel placement
                </Button>
              </div>
            )}
            {pendingPin && (
              <div className="rounded-xl border border-border bg-card p-3 shadow-sm">
                <div className="flex items-center gap-1.5 text-xs font-medium text-primary">
                  <MapPin size={13} aria-hidden="true" />
                  <span>{pinContext}</span>
                </div>
                <textarea
                  autoFocus
                  value={body}
                  onChange={(event) => setBody(event.target.value)}
                  aria-label="New comment"
                  placeholder="Add a comment…"
                  maxLength={4000}
                  rows={3}
                  className="mt-2 w-full resize-y rounded-lg border border-border bg-background px-2.5 py-2 text-sm outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-ring"
                />
                {error && (
                  <p role="alert" className="mt-1.5 text-xs text-danger">
                    {error}
                  </p>
                )}
                <div className="mt-2 flex justify-end gap-1.5">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      onDiscardPending()
                      setBody('')
                      setError(null)
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    disabled={!body.trim() || createComment.isPending}
                    onClick={submitComment}
                  >
                    <MapPinPlus size={14} aria-hidden="true" />
                    {createComment.isPending ? 'Posting…' : 'Post comment'}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="space-y-2.5 p-3">
          {comments.isPending ? (
            <div className="space-y-2" aria-label="Loading comments">
              <Skeleton className="h-24 rounded-xl" />
              <Skeleton className="h-24 rounded-xl" />
            </div>
          ) : comments.isError ? (
            <ErrorState
              message={errorMessage(comments.error)}
              onRetry={() => void comments.refetch()}
            />
          ) : visible.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-5 text-center">
              <MessageSquare
                size={20}
                aria-hidden="true"
                className="mx-auto text-muted"
              />
              <p className="mt-2 text-sm font-medium">
                {filter === 'open'
                  ? 'No open comments'
                  : 'No resolved comments'}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                {filter === 'open'
                  ? canEdit
                    ? 'Add a comment to start a discussion pinned to the board.'
                    : 'Comments from collaborators will appear here.'
                  : 'Resolved threads stay available for reference.'}
              </p>
            </div>
          ) : (
            visible.map((thread) => (
              <ThreadCard
                key={thread.id}
                thread={thread}
                elements={elements}
                canEdit={canEdit}
                selected={thread.id === selectedCommentId}
                onSelect={() => onSelectComment(thread.id)}
              />
            ))
          )}
        </div>
      </div>

      {!canEdit && (
        <p className="border-t border-border px-3 py-2 text-[11px] text-muted">
          You can read comments but need edit access to reply or resolve them.
        </p>
      )}
    </aside>
  )
}
