import { useEffect, useState } from 'react'
import { Outlet, useLocation, useOutletContext } from 'react-router'
import { CreateBoardDialog } from '@/components/boards/create-board-dialog'
import { Drawer } from '@/components/ui/dialog'
import { Sidebar } from './sidebar'
import { Topbar } from './topbar'

export type AppShellContext = { openCreateBoard: () => void }

export function useAppShell() {
  return useOutletContext<AppShellContext>()
}

export function AppShell() {
  const [mobileNav, setMobileNav] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const location = useLocation()

  useEffect(() => {
    setMobileNav(false)
  }, [location.pathname])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.key.toLowerCase() !== 'n'
      ) {
        return
      }
      const target = event.target as HTMLElement | null
      if (
        target?.closest(
          'input, textarea, select, button, a, [contenteditable="true"]',
        )
      ) {
        return
      }
      event.preventDefault()
      setCreateOpen(true)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <div className="min-h-dvh bg-background">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-lg focus:bg-card focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:shadow-lg focus:outline-2 focus:outline-ring"
      >
        Skip to content
      </a>
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 border-r border-border bg-sidebar lg:block">
        <Sidebar onNewBoard={() => setCreateOpen(true)} />
      </aside>
      <Drawer
        open={mobileNav}
        onClose={() => setMobileNav(false)}
        label="Navigation"
      >
        <Sidebar
          onNewBoard={() => setCreateOpen(true)}
          onNavigate={() => setMobileNav(false)}
        />
      </Drawer>
      <div className="lg:pl-64">
        <Topbar onOpenMenu={() => setMobileNav(true)} />
        <main id="main-content" tabIndex={-1} className="outline-none">
          <Outlet context={{ openCreateBoard: () => setCreateOpen(true) }} />
        </main>
      </div>
      <CreateBoardDialog open={createOpen} onOpenChange={setCreateOpen} />
    </div>
  )
}
