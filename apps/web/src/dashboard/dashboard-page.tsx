import { useEffect, useState, type ReactNode } from 'react'
import {
  Clock3,
  LayoutGrid,
  Loader2,
  Plus,
  Search,
  Star,
  Users,
  X,
} from 'lucide-react'
import { useSearchParams } from 'react-router'
import type {
  BoardFilter,
  BoardListQueryInput,
  BoardOrder,
  BoardSort,
  BoardSummary,
} from '@collabdraw/shared'
import type { LucideIcon } from 'lucide-react'
import {
  BoardGrid,
  BoardGridSkeleton,
  type BoardActions,
} from '@/components/boards/board-card'
import {
  DeleteBoardDialog,
  RenameBoardDialog,
} from '@/components/boards/board-dialogs'
import { useAppShell } from '@/components/layout/app-shell'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { Input } from '@/components/ui/input'
import { useToast } from '@/components/ui/toast'
import { errorMessage } from '@/lib/api'
import {
  flattenBoards,
  useBoards,
  useDuplicateBoard,
  useInfiniteBoards,
} from '@/lib/boards'
import { useDebouncedValue } from '@/lib/use-debounced-value'
import { cn } from '@/lib/utils'

type DashboardView = 'overview' | 'favourite' | 'shared'

const sortOptions = [
  { value: 'updated', label: 'Last updated' },
  { value: 'created', label: 'Recently created' },
  { value: 'title', label: 'Name A–Z' },
  { value: 'title-desc', label: 'Name Z–A' },
] as const

type SortValue = (typeof sortOptions)[number]['value']

function parseSort(value: string | null): SortValue {
  return sortOptions.some((option) => option.value === value)
    ? (value as SortValue)
    : 'updated'
}

function sortQuery(value: SortValue): { sort: BoardSort; order?: BoardOrder } {
  if (value === 'created') return { sort: 'createdAt', order: 'desc' }
  if (value === 'title') return { sort: 'title', order: 'asc' }
  if (value === 'title-desc') return { sort: 'title', order: 'desc' }
  return { sort: 'updatedAt', order: 'desc' }
}

type EmptyCopy = {
  title: string
  description: string
  action?: ReactNode
}

function BoardSection({
  id,
  title,
  icon: Icon,
  description,
  count,
  children,
  hideHeading,
}: {
  id: string
  title: string
  icon: LucideIcon
  description?: string
  count?: number | undefined
  children: ReactNode
  hideHeading?: boolean | undefined
}) {
  if (hideHeading) {
    return (
      <section id={id} aria-label={title}>
        {children}
      </section>
    )
  }
  return (
    <section id={id} aria-labelledby={id + '-heading'} className="scroll-mt-24">
      <div className="mb-4 flex items-end justify-between gap-3">
        <div>
          <h2
            id={id + '-heading'}
            className="flex items-center gap-2 text-base font-semibold tracking-tight"
          >
            <Icon size={17} className="text-muted" aria-hidden="true" />
            {title}
            {typeof count === 'number' && count > 0 && (
              <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-muted">
                {count}
              </span>
            )}
          </h2>
          {description && (
            <p className="mt-1 text-sm text-muted">{description}</p>
          )}
        </div>
      </div>
      {children}
    </section>
  )
}

function FlatBoardSection({
  id,
  title,
  icon,
  query,
  empty,
  actions,
  hideWhenEmpty,
}: {
  id: string
  title: string
  icon: LucideIcon
  query: BoardListQueryInput
  empty: EmptyCopy
  actions: BoardActions
  hideWhenEmpty?: boolean
}) {
  const boards = useBoards(query)
  const items = boards.data?.data.items

  if (hideWhenEmpty && !boards.isPending && !boards.isError && !items?.length)
    return null

  return (
    <BoardSection
      id={id}
      title={title}
      icon={icon}
      count={boards.data?.data.total}
    >
      {boards.isPending ? (
        <BoardGridSkeleton />
      ) : boards.isError ? (
        <ErrorState
          message={errorMessage(boards.error)}
          onRetry={() => void boards.refetch()}
        />
      ) : items && items.length > 0 ? (
        <div
          className={cn(boards.isFetching && 'opacity-70 transition-opacity')}
        >
          <BoardGrid boards={items} {...actions} />
        </div>
      ) : (
        <EmptyState icon={icon} {...empty} />
      )}
    </BoardSection>
  )
}

function InfiniteBoardSection({
  id,
  title,
  icon,
  query,
  empty,
  actions,
  hideHeading,
}: {
  id: string
  title: string
  icon: LucideIcon
  query: BoardListQueryInput
  empty: EmptyCopy
  actions: BoardActions
  hideHeading?: boolean
}) {
  const boards = useInfiniteBoards(query)
  const items = boards.data ? flattenBoards(boards.data.pages) : undefined

  return (
    <BoardSection
      id={id}
      title={title}
      icon={icon}
      hideHeading={hideHeading}
      count={boards.data?.pages[0]?.data.total}
    >
      {boards.isPending ? (
        <BoardGridSkeleton count={6} />
      ) : boards.isError ? (
        <ErrorState
          message={errorMessage(boards.error)}
          onRetry={() => void boards.refetch()}
        />
      ) : items && items.length > 0 ? (
        <>
          <BoardGrid boards={items} {...actions} />
          {boards.hasNextPage && (
            <div className="mt-5 flex justify-center">
              <Button
                variant="outline"
                onClick={() => void boards.fetchNextPage()}
                disabled={boards.isFetchingNextPage}
              >
                {boards.isFetchingNextPage && (
                  <Loader2
                    size={16}
                    aria-hidden="true"
                    className="animate-spin motion-reduce:animate-none"
                  />
                )}
                {boards.isFetchingNextPage
                  ? 'Loading boards…'
                  : 'Load more boards'}
              </Button>
            </div>
          )}
        </>
      ) : (
        <EmptyState icon={icon} {...empty} />
      )}
    </BoardSection>
  )
}

export function DashboardPage({ view = 'overview' }: { view?: DashboardView }) {
  const { openCreateBoard } = useAppShell()
  const [params, setParams] = useSearchParams()
  const search = params.get('q') ?? ''
  const sortValue = parseSort(params.get('sort'))
  const [searchInput, setSearchInput] = useState(search)
  const debouncedSearch = useDebouncedValue(searchInput, 250)
  const [renameTarget, setRenameTarget] = useState<BoardSummary | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<BoardSummary | null>(null)
  const duplicate = useDuplicateBoard()
  const { showToast } = useToast()

  useEffect(() => {
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        if ((next.get('q') ?? '') === debouncedSearch) return previous
        if (debouncedSearch) next.set('q', debouncedSearch)
        else next.delete('q')
        return next
      },
      { replace: true },
    )
  }, [debouncedSearch, setParams])

  function listQuery(filter: BoardFilter, pageSize: number) {
    const { sort, order } = sortQuery(sortValue)
    return {
      filter,
      search: debouncedSearch,
      pageSize,
      sort,
      ...(order ? { order } : {}),
    }
  }

  const actions: BoardActions = {
    onRename: setRenameTarget,
    onDelete: setDeleteTarget,
    onDuplicate: (board) =>
      duplicate.mutate(board.id, {
        onSuccess: () => showToast('Board duplicated'),
        onError: (error) => showToast(errorMessage(error), 'error'),
      }),
  }

  const newBoardAction = (
    <Button onClick={openCreateBoard}>
      <Plus size={16} aria-hidden="true" />
      New board
    </Button>
  )

  const copy = {
    overview: {
      title: 'Your boards',
      description: 'Everything you own or collaborate on, in one place.',
    },
    favourite: {
      title: 'Favourites',
      description: 'The boards you starred for quick access.',
    },
    shared: {
      title: 'Shared with me',
      description: 'Boards that teammates have shared with you.',
    },
  }[view]

  const searching = debouncedSearch.length > 0

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {copy.title}
          </h1>
          <p className="mt-1 text-sm text-muted">{copy.description}</p>
        </div>
        <div className="[&>button]:w-full sm:[&>button]:w-auto">
          {newBoardAction}
        </div>
      </div>

      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1 sm:max-w-md">
          <Search
            aria-hidden="true"
            size={17}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
          />
          <label htmlFor="board-search" className="sr-only">
            Search boards
          </label>
          <Input
            id="board-search"
            type="search"
            placeholder="Search boards"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            className="pl-10 pr-10 [&::-webkit-search-cancel-button]:hidden"
          />
          {searchInput && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setSearchInput('')}
              className="absolute right-1.5 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-muted outline-none hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X size={15} aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="board-sort" className="text-sm text-muted">
            Sort
          </label>
          <select
            id="board-sort"
            value={sortValue}
            onChange={(event) => {
              const next = new URLSearchParams(params)
              next.set('sort', event.target.value)
              setParams(next, { replace: true })
            }}
            className="min-h-11 rounded-lg border border-border bg-card px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {sortOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="mt-8 space-y-10">
        {view === 'overview' ? (
          searching ? (
            <FlatBoardSection
              id="search-results"
              title={`Results for “${debouncedSearch}”`}
              icon={Search}
              query={listQuery('all', 30)}
              actions={actions}
              empty={{
                title: 'No matching boards',
                description: 'Try a different name or clear the search.',
                action: (
                  <Button variant="outline" onClick={() => setSearchInput('')}>
                    Clear search
                  </Button>
                ),
              }}
            />
          ) : (
            <>
              <FlatBoardSection
                id="favourites"
                title="Favourites"
                icon={Star}
                query={listQuery('favourite', 24)}
                actions={actions}
                hideWhenEmpty
                empty={{
                  title: 'No favourites yet',
                  description: 'Star a board to keep it within reach.',
                }}
              />
              <FlatBoardSection
                id="recent"
                title="Recent boards"
                icon={Clock3}
                query={listQuery('all', 6)}
                actions={actions}
                hideWhenEmpty
                empty={{
                  title: 'Nothing recent yet',
                  description: 'Boards you open or edit show up here.',
                  action: newBoardAction,
                }}
              />
              <InfiniteBoardSection
                id="my-boards"
                title="My boards"
                icon={LayoutGrid}
                query={listQuery('owned', 8)}
                actions={actions}
                empty={{
                  title: 'Create your first board',
                  description:
                    'Start a whiteboard for a brainstorm, plan, or retro.',
                  action: newBoardAction,
                }}
              />
              <InfiniteBoardSection
                id="shared"
                title="Shared with me"
                icon={Users}
                query={listQuery('shared', 8)}
                actions={actions}
                empty={{
                  title: 'Nothing shared with you yet',
                  description: 'Boards that teammates share will appear here.',
                }}
              />
            </>
          )
        ) : (
          <InfiniteBoardSection
            id="collection"
            title={view === 'favourite' ? 'Favourite boards' : 'Shared boards'}
            icon={view === 'favourite' ? Star : Users}
            query={listQuery(view === 'favourite' ? 'favourite' : 'shared', 12)}
            actions={actions}
            hideHeading
            empty={
              view === 'favourite'
                ? {
                    title: 'No favourite boards',
                    description:
                      'Star a board from your dashboard to see it here.',
                  }
                : {
                    title: 'Nothing shared with you yet',
                    description:
                      'Boards that teammates share will appear here.',
                  }
            }
          />
        )}
      </div>

      <RenameBoardDialog
        board={renameTarget}
        onClose={() => setRenameTarget(null)}
      />
      <DeleteBoardDialog
        board={deleteTarget}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  )
}
