import { Link, Outlet } from 'react-router'
import { BrandMark } from '@/components/brand'

export function AuthLayout() {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <Link
          to="/"
          className="flex items-center gap-2.5 rounded-md font-semibold tracking-tight outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <BrandMark />
          WeDraw
        </Link>
        <nav aria-label="Secondary" className="flex items-center gap-4">
          <Link
            to="/explore"
            className="rounded-sm text-sm font-medium text-muted outline-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            Explore
          </Link>
          <Link
            to="/status"
            className="rounded-sm text-sm font-medium text-muted outline-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            API status
          </Link>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-8 sm:px-8 sm:py-14">
        <Outlet />
      </main>
    </div>
  )
}
