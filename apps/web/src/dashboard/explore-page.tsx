import { Search } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { useSession } from '@/auth/session'
import { BrandMark } from '@/components/brand'
import { BoardPreview } from '@/components/boards/board-card'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { errorMessage } from '@/lib/api'
import { usePublicBoards } from '@/lib/boards'
import { fullDate } from '@/lib/format'
import { useDebouncedValue } from '@/lib/use-debounced-value'
import { ThemeToggle } from '@/theme/theme-toggle'

const PAGE_SIZE = 24

export function ExplorePage() {
  const { user } = useSession()
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const debounced = useDebouncedValue(search)
  const boards = usePublicBoards({
    search: debounced,
    page,
    pageSize: PAGE_SIZE,
  })
  const data = boards.data?.data

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <Link
          to="/"
          className="flex items-center gap-2.5 rounded-md font-semibold tracking-tight outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <BrandMark />
          WeDraw
        </Link>
        <div className="flex items-center gap-3">
          <ThemeToggle />
          <Link
            to={user ? '/dashboard' : '/login'}
            className="rounded-sm text-sm font-medium text-muted outline-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            {user ? 'Dashboard' : 'Sign in'}
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-8 sm:px-8">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          Explore public boards
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
          View-only boards their owners chose to make public. Open one to look
          around without signing in.
        </p>
        <div className="relative mt-6 max-w-md">
          <Search
            size={16}
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"
          />
          <Input
            type="search"
            value={search}
            placeholder="Search public boards"
            aria-label="Search public boards"
            className="pl-9"
            onChange={(event) => {
              setSearch(event.target.value)
              setPage(1)
            }}
          />
        </div>

        <div className="mt-6">
          {boards.isPending ? (
            <div
              className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
              aria-busy="true"
              aria-label="Loading public boards"
            >
              {Array.from({ length: 6 }, (_, index) => (
                <Skeleton key={index} className="h-24 rounded-xl" />
              ))}
            </div>
          ) : boards.isError ? (
            <ErrorState
              message={errorMessage(boards.error)}
              onRetry={() => void boards.refetch()}
            />
          ) : data && data.items.length === 0 ? (
            <EmptyState
              icon={Search}
              title="No public boards yet"
              description={
                debounced
                  ? 'No board matches that search.'
                  : 'When owners make a board public, it shows up here.'
              }
            />
          ) : (
            <>
              <ul className="grid list-none gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {data?.items.map((board) => (
                  <li key={board.id}>
                    <Link
                      to={'/board/' + board.id}
                      className="block h-full overflow-hidden rounded-xl border border-border bg-card outline-none transition-colors hover:border-ring/70 focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <BoardPreview
                        id={board.id}
                        hasThumbnail={board.hasThumbnail}
                        thumbnailUpdatedAt={board.thumbnailUpdatedAt}
                        alt={board.title + ' preview'}
                      />
                      <div className="p-4">
                        <h2 className="truncate text-sm font-semibold">
                          {board.title}
                        </h2>
                        <p className="mt-1 truncate text-xs text-muted">
                          {board.ownerName || 'Unknown owner'} · updated{' '}
                          {fullDate(board.updatedAt)}
                        </p>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
              {data && data.totalPages > 1 && (
                <div className="mt-6 flex items-center justify-between gap-3">
                  <p className="text-sm text-muted">
                    Page {data.page} of {data.totalPages}
                  </p>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page <= 1}
                      onClick={() => setPage((current) => current - 1)}
                    >
                      Previous
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page >= data.totalPages}
                      onClick={() => setPage((current) => current + 1)}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  )
}
