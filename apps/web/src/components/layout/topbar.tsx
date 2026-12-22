import { Menu as MenuIcon } from 'lucide-react'
import { Link } from 'react-router'
import { BrandMark } from '@/components/brand'
import { Button } from '@/components/ui/button'
import { ThemeToggle } from '@/theme/theme-toggle'
import { ProfileMenu } from './profile-menu'

export function Topbar({ onOpenMenu }: { onOpenMenu: () => void }) {
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-border bg-background/90 px-4 backdrop-blur sm:px-6 lg:px-8">
      <Button
        variant="ghost"
        size="icon"
        className="lg:hidden"
        aria-label="Open navigation"
        onClick={onOpenMenu}
      >
        <MenuIcon size={20} aria-hidden="true" />
      </Button>
      <Link
        to="/dashboard"
        className="flex items-center gap-2 rounded-md font-semibold tracking-tight outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
      >
        <BrandMark className="size-7" />
        CollabDraw
      </Link>
      <div className="ml-auto flex items-center gap-1">
        <ThemeToggle />
        <ProfileMenu />
      </div>
    </header>
  )
}
