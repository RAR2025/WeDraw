import {
  ArrowLeft,
  Download,
  History,
  LogIn,
  MessageSquare,
  PenTool,
  Share2,
  Star,
} from 'lucide-react'
import { useState } from 'react'
import { useSession } from '@/auth/session'
import { Navigate, useLocation, useNavigate, useParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { ShareDialog } from '@/components/sharing/share-dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { useToast } from '@/components/ui/toast'
import { errorMessage } from '@/lib/api'
import { useBoard, useFavouriteBoard } from '@/lib/boards'
import { useBoardComments } from '@/lib/comments'
import { roleLabel } from '@/lib/format'
import { ThemeToggle } from '@/theme/theme-toggle'
import { cn } from '@/lib/utils'

import {
  CollaborativeCanvas,
  type EditorPanel,
} from './collaborative-canvas'

function EditorSkeleton() {
  return (
    <div
      className="flex h-dvh flex-col bg-background"
      aria-busy="true"
      aria-label="Loading board"
    >
      <div className="flex h-14 items-center gap-3 border-b border-border bg-card px-3">
        <Skeleton className="size-9 rounded-lg" />
        <Skeleton className="h-5 w-40" />
        <div className="ml-auto flex gap-2">
          <Skeleton className="size-9 rounded-lg" />
          <Skeleton className="size-9 rounded-lg" />
        </div>
      </div>
      <div className="flex min-h-0 flex-1">
        <div className="hidden w-14 border-r border-border bg-card sm:block" />
        <Skeleton className="m-4 flex-1 rounded-2xl" />
      </div>
    </div>
  )
}

export default function BoardEditorPage() {
  const { boardId } = useParams()
  const { user, loading } = useSession()
  const board = useBoard(boardId, !loading)
  const navigate = useNavigate()
  const favourite = useFavouriteBoard()
  const { showToast } = useToast()
  const location = useLocation()
  const locationState = location.state as {
    initialGuestUpdate?: Uint8Array
  } | null
  const [shareOpen, setShareOpen] = useState(false)
  const [activePanel, setActivePanel] = useState<EditorPanel | null>(null)
  const comments = useBoardComments(
    boardId ?? '',
    !loading && !board.isPending && !board.isError,
  )
  const openCommentCount =
    comments.data?.data.items.filter((thread) => thread.resolvedAt === null)
      .length ?? 0

  if (loading || board.isPending) return <EditorSkeleton />

  if (board.isError) {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-4 bg-background p-6 text-center">
        <span className="flex size-12 items-center justify-center rounded-full bg-danger/10 text-danger">
          <PenTool size={22} aria-hidden="true" />
        </span>
        <div>
          <h1 className="text-lg font-semibold">We couldn’t open this board</h1>
          <p role="alert" className="mt-1 max-w-sm text-sm text-muted">
            {errorMessage(board.error)}
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <Button variant="outline" onClick={() => void board.refetch()}>
            Try again
          </Button>
          <Button onClick={() => void navigate(user ? '/dashboard' : '/')}>
            {user ? 'Back to dashboard' : 'Back to home'}
          </Button>
        </div>
      </div>
    )
  }

  const data = board.data.data
  if (!loading && !user && data.access === 'PRIVATE') {
    return <Navigate to="/login" state={{ from: location }} replace />
  }
  const canShare = Boolean(user) && data.isMember

  return (
    <div className="flex h-dvh flex-col bg-background">
      <header className="flex h-14 shrink-0 items-center gap-1.5 border-b border-border bg-card px-2 sm:gap-2 sm:px-4">
        <Button
          variant="ghost"
          size="icon"
          aria-label={user ? 'Back to dashboard' : 'Back to home'}
          onClick={() => void navigate(user ? '/dashboard' : '/')}
        >
          <ArrowLeft size={19} aria-hidden="true" />
        </Button>
        <div className="flex min-w-0 items-center gap-2">
          <h1 className="truncate text-sm font-semibold sm:text-base">
            {data.title}
          </h1>
          {data.role !== 'VIEWER' && (
            <span className="hidden shrink-0 rounded-full border border-border bg-secondary px-2 py-0.5 text-[11px] font-medium text-muted sm:inline">
              {roleLabel(data.role)}
            </span>
          )}
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-0.5 sm:gap-1">
          {user && data.isMember && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-pressed={data.isFavourite}
              aria-label={
                data.isFavourite
                  ? 'Remove from favourites'
                  : 'Add to favourites'
              }
              disabled={favourite.isPending}
              onClick={() =>
                favourite.mutate(
                  { boardId: data.id, favourite: !data.isFavourite },
                  {
                    onError: (error) => showToast(errorMessage(error), 'error'),
                  },
                )
              }
            >
              <Star
                size={18}
                aria-hidden="true"
                className={cn(data.isFavourite && 'fill-warning text-warning')}
              />
            </Button>
          )}
          <Button
            variant={activePanel === 'comments' ? 'secondary' : 'ghost'}
            size="icon-sm"
            aria-label={
              openCommentCount > 0
                ? `Comments (${openCommentCount} open)`
                : 'Comments'
            }
            aria-pressed={activePanel === 'comments'}
            title="Comments"
            onClick={() =>
              setActivePanel((current) =>
                current === 'comments' ? null : 'comments',
              )
            }
            className="relative"
          >
            <MessageSquare size={17} aria-hidden="true" />
            {openCommentCount > 0 && (
              <span
                aria-hidden="true"
                className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-primary px-1 text-[10px] font-semibold leading-4 text-primary-foreground"
              >
                {openCommentCount > 99 ? '99+' : openCommentCount}
              </span>
            )}
          </Button>
          <Button
            variant={activePanel === 'history' ? 'secondary' : 'ghost'}
            size="icon-sm"
            aria-label="Version history"
            aria-pressed={activePanel === 'history'}
            title="Version history"
            onClick={() =>
              setActivePanel((current) =>
                current === 'history' ? null : 'history',
              )
            }
          >
            <History size={17} aria-hidden="true" />
          </Button>
          <Button
            variant={activePanel === 'export' ? 'secondary' : 'ghost'}
            size="icon-sm"
            aria-label="Export drawing"
            aria-pressed={activePanel === 'export'}
            title="Export drawing"
            onClick={() =>
              setActivePanel((current) =>
                current === 'export' ? null : 'export',
              )
            }
          >
            <Download size={17} aria-hidden="true" />
          </Button>
          {canShare && (
            <Button
              variant="outline"
              size="sm"
              aria-label="Share"
              aria-haspopup="dialog"
              onClick={() => setShareOpen(true)}
              className="size-9 px-0 sm:w-auto sm:px-3"
            >
              <Share2 size={15} aria-hidden="true" />
              <span className="hidden sm:inline">Share</span>
            </Button>
          )}
          {!user && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => void navigate('/login')}
              className="size-9 px-0 sm:w-auto sm:px-3"
            >
              <LogIn size={15} aria-hidden="true" />
              <span className="hidden sm:inline">Sign in to edit</span>
            </Button>
          )}
          <ThemeToggle />
        </div>
      </header>

      {canShare && (
        <ShareDialog
          board={data}
          open={shareOpen}
          onClose={() => setShareOpen(false)}
        />
      )}

      <CollaborativeCanvas
        key={data.id + ':' + (user?.uid ?? 'guest')}
        boardId={data.id}
        title={data.title}
        user={user}
        activePanel={activePanel}
        onPanelChange={setActivePanel}
        {...(locationState?.initialGuestUpdate
          ? { initialGuestUpdate: locationState.initialGuestUpdate }
          : {})}
      />
    </div>
  )
}
