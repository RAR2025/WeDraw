import { Globe, LayoutDashboard, Plus, Star, Trash2, Users } from 'lucide-react'
import { NavLink } from 'react-router'
import { BrandMark } from '@/components/brand'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const navigation = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/favourites', label: 'Favourites', icon: Star, end: false },
  { to: '/shared', label: 'Shared with me', icon: Users, end: false },
  { to: '/explore', label: 'Explore', icon: Globe, end: false },
  { to: '/trash', label: 'Trash', icon: Trash2, end: false },
]

export function Sidebar({
  onNewBoard,
  onNavigate,
}: {
  onNewBoard: () => void
  onNavigate?: () => void
}) {
  return (
    <div className="flex h-full flex-col gap-6 p-4">
      <div className="flex items-center gap-2.5 px-1">
        <BrandMark />
        <span className="text-[15px] font-semibold tracking-tight">
          WeDraw
        </span>
      </div>
      <Button
        className="w-full justify-start"
        onClick={() => {
          onNewBoard()
          onNavigate?.()
        }}
      >
        <Plus size={17} aria-hidden="true" />
        New board
      </Button>
      <nav aria-label="Main navigation" className="space-y-1">
        {navigation.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                isActive
                  ? 'bg-primary-soft text-primary'
                  : 'text-muted hover:bg-secondary hover:text-foreground',
              )
            }
          >
            <Icon size={17} aria-hidden="true" />
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="mt-auto hidden rounded-xl border border-border bg-card p-3 text-xs leading-relaxed text-muted lg:block">
        <p className="font-medium text-foreground">Quick tip</p>
        <p className="mt-1">
          Press{' '}
          <kbd className="rounded border border-border bg-secondary px-1.5 py-0.5 font-sans text-[11px] font-medium text-foreground">
            N
          </kbd>{' '}
          anywhere to start a new board.
        </p>
      </div>
    </div>
  )
}
