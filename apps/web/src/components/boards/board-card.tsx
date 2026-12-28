import type { BoardSummary } from '@wedraw/shared'
import {
  Copy,
  MoreHorizontal,
  Pencil,
  SquareArrowOutUpRight,
  Star,
  Trash2,
} from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { Menu, type MenuItem } from '@/components/ui/menu'
import { Skeleton } from '@/components/ui/skeleton'
import { useToast } from '@/components/ui/toast'
import { errorMessage } from '@/lib/api'
import { useFavouriteBoard } from '@/lib/boards'
import { ownerName, relativeTime, roleLabel } from '@/lib/format'
import { BoardThumbnail } from '@/components/boards/board-thumbnail'
import { cn } from '@/lib/utils'

export type BoardActions = {
  onRename: (board: BoardSummary) => void
  onDelete: (board: BoardSummary) => void
  onDuplicate: (board: BoardSummary) => void
}

function hash(value: string) {
  let result = 0
  for (let index = 0; index < value.length; index += 1) {
    result = (result * 31 + value.charCodeAt(index)) >>> 0
  }
  return result
}

function PreviewFallback({ id }: { id: string }) {
  const variant = hash(id) % 3
  return (
    <div
      aria-hidden="true"
      className="canvas-dots absolute inset-0 overflow-hidden"
    >
      {variant === 0 && (
        <>
          <span className="absolute left-[12%] top-[22%] h-[24%] w-[44%] rounded-lg bg-primary/20" />
          <span className="absolute right-[14%] top-[34%] size-[28%] rounded-full bg-primary/10 ring-1 ring-primary/20" />
          <span className="absolute bottom-[18%] left-[26%] h-[10%] w-[34%] rounded-full bg-primary/25" />
        </>
      )}
      {variant === 1 && (
        <>
          <span className="absolute left-[16%] top-[26%] size-[30%] rounded-full bg-primary/15" />
          <span className="absolute right-[18%] top-[20%] h-[38%] w-[30%] rotate-6 rounded-lg bg-primary/20" />
          <span className="absolute bottom-[16%] left-[20%] h-[8%] w-[52%] rounded-full bg-primary/25" />
        </>
      )}
      {variant === 2 && (
        <>
          <span className="absolute left-[14%] top-[20%] h-[34%] w-[38%] -rotate-3 rounded-lg bg-primary/15" />
          <span className="absolute bottom-[20%] right-[14%] h-[30%] w-[36%] rounded-full bg-primary/20" />
          <span className="absolute left-[38%] top-[42%] h-[8%] w-[34%] rounded-full bg-primary/30" />
        </>
      )}
    </div>
  )
}

export function BoardPreview({
  id,
  hasThumbnail = false,
  thumbnailUpdatedAt = null,
  disabled = false,
  alt = '',
  className,
}: {
  id: string
  hasThumbnail?: boolean
  thumbnailUpdatedAt?: string | null
  disabled?: boolean
  alt?: string
  className?: string
}) {
  return (
    <BoardThumbnail
      boardId={id}
      hasThumbnail={hasThumbnail}
      thumbnailUpdatedAt={thumbnailUpdatedAt}
      disabled={disabled}
      alt={alt}
      className={cn('rounded-t-xl border-b border-border', className)}
      fallback={<PreviewFallback id={id} />}
    />
  )
}

export function BoardCard({
  board,
  onRename,
  onDelete,
  onDuplicate,
}: { board: BoardSummary } & BoardActions) {
  const navigate = useNavigate()
  const favourite = useFavouriteBoard()
  const { showToast } = useToast()
  const pending =
    favourite.isPending && favourite.variables?.boardId === board.id

  const items: MenuItem[] = [
    {
      label: 'Open board',
      icon: SquareArrowOutUpRight,
      onSelect: () => void navigate('/board/' + board.id),
    },
    ...(board.isOwner
      ? [
          {
            label: 'Rename',
            icon: Pencil,
            onSelect: () => onRename(board),
          },
        ]
      : []),
    {
      label: 'Duplicate',
      icon: Copy,
      onSelect: () => onDuplicate(board),
    },
    ...(board.isOwner
      ? [
          {
            label: 'Move to trash',
            icon: Trash2,
            tone: 'danger' as const,
            onSelect: () => onDelete(board),
          },
        ]
      : []),
  ]

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-xl border border-border bg-card transition-shadow hover:shadow-md hover:shadow-black/5 focus-within:ring-2 focus-within:ring-ring">
      <Link
        to={'/board/' + board.id}
        aria-label={'Open ' + board.title}
        className="block rounded-t-xl outline-none"
      >
        <BoardPreview
          id={board.id}
          hasThumbnail={board.hasThumbnail}
          thumbnailUpdatedAt={board.thumbnailUpdatedAt}
          alt={board.title + ' preview'}
        />
      </Link>
      <button
        type="button"
        aria-pressed={board.isFavourite}
        aria-label={
          board.isFavourite
            ? `Remove ${board.title} from favourites`
            : `Add ${board.title} to favourites`
        }
        disabled={pending}
        onClick={() =>
          favourite.mutate(
            { boardId: board.id, favourite: !board.isFavourite },
            {
              onError: (error) => showToast(errorMessage(error), 'error'),
            },
          )
        }
        className={cn(
          'absolute right-2.5 top-2.5 flex size-8 items-center justify-center rounded-full border border-border bg-card/95 text-muted shadow-sm outline-none transition-colors hover:text-warning focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60',
          board.isFavourite && 'text-warning',
        )}
      >
        <Star
          size={15}
          aria-hidden="true"
          className={board.isFavourite ? 'fill-current' : undefined}
        />
      </button>
      <div className="flex items-start justify-between gap-2 p-3.5">
        <div className="min-w-0">
          <Link
            to={'/board/' + board.id}
            className="block truncate rounded-sm text-sm font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            {board.title}
          </Link>
          <p className="mt-1 truncate text-xs text-muted">
            {board.isOwner
              ? 'Owned by you'
              : ownerName(board.owner) + ' · ' + roleLabel(board.role)}
            {' · '}
            {relativeTime(board.updatedAt)}
          </p>
        </div>
        <Menu
          label={'Actions for ' + board.title}
          trigger={<MoreHorizontal size={17} aria-hidden="true" />}
          triggerClassName="-mr-1 flex size-8 shrink-0 items-center justify-center rounded-lg text-muted outline-none transition-colors hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          items={items}
        />
      </div>
    </article>
  )
}

export function BoardGrid({
  boards,
  ...actions
}: { boards: BoardSummary[] } & BoardActions) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {boards.map((board) => (
        <BoardCard key={board.id} board={board} {...actions} />
      ))}
    </div>
  )
}

export function BoardGridSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: count }, (_, index) => (
        <div
          key={index}
          className="overflow-hidden rounded-xl border border-border bg-card"
        >
          <Skeleton className="aspect-[16/10] rounded-none" />
          <div className="space-y-2 p-3.5">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  )
}
