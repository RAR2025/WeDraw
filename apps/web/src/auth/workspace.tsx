import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { signOut } from 'firebase/auth'
import { LogOut, Monitor, Moon, Sun, type LucideIcon } from 'lucide-react'
import { useNavigate } from 'react-router'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { useToast } from '@/components/ui/toast'
import { useCurrentUser } from '@/lib/user'
import { cn } from '@/lib/utils'
import { useTheme, type Theme } from '@/theme/theme'
import { browserAuth } from './firebase'
import { useSession } from './session'

const themeChoices: { value: Theme; label: string; icon: LucideIcon }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
]

export function Workspace() {
  const { user } = useSession()
  const profile = useCurrentUser()
  const { theme, setTheme } = useTheme()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { showToast } = useToast()
  const [leaving, setLeaving] = useState(false)

  const name =
    profile.data?.displayName || user?.displayName || user?.email || 'Signed in'
  const email = profile.data?.email || user?.email || ''
  const secondaryEmail = email === name ? '' : email

  async function logout() {
    if (!browserAuth || leaving) return
    setLeaving(true)
    try {
      await signOut(browserAuth)
      queryClient.clear()
      void navigate('/login')
    } catch {
      showToast('Could not sign out. Try again.', 'error')
      setLeaving(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
        Account settings
      </h1>
      <p className="mt-1 text-sm text-muted">
        Manage your profile and appearance preferences.
      </p>

      <div className="mt-6 space-y-4">
        <section
          aria-labelledby="profile-heading"
          className="rounded-xl border border-border bg-card p-5"
        >
          <h2 id="profile-heading" className="text-sm font-semibold">
            Profile
          </h2>
          {profile.isPending ? (
            <p role="status" className="mt-3 text-sm text-muted">
              Loading your account…
            </p>
          ) : profile.isError ? (
            <div className="mt-3 space-y-3">
              <p role="alert" className="text-sm text-danger">
                {profile.error.message}
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void profile.refetch()}
              >
                Try again
              </Button>
            </div>
          ) : (
            <div className="mt-4 flex items-center gap-3">
              <Avatar name={name} className="size-11" />
              <div className="min-w-0">
                <p className="truncate font-medium">{name}</p>
                {secondaryEmail && (
                  <p className="truncate text-sm text-muted">
                    {secondaryEmail}
                  </p>
                )}
                <p className="mt-0.5 text-xs text-muted">
                  Profile details come from your Firebase account.
                </p>
              </div>
            </div>
          )}
        </section>

        <section
          aria-labelledby="appearance-heading"
          className="rounded-xl border border-border bg-card p-5"
        >
          <h2 id="appearance-heading" className="text-sm font-semibold">
            Appearance
          </h2>
          <p className="mt-1 text-sm text-muted">
            Choose how CollabDraw looks on this device.
          </p>
          <div
            role="radiogroup"
            aria-labelledby="appearance-heading"
            className="mt-4 grid gap-2 sm:grid-cols-3"
          >
            {themeChoices.map(({ value, label, icon: Icon }) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={theme === value}
                onClick={() => setTheme(value)}
                className={cn(
                  'flex min-h-11 items-center gap-2 rounded-lg border px-3 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                  theme === value
                    ? 'border-primary bg-primary-soft font-medium text-primary'
                    : 'border-border text-muted hover:bg-secondary hover:text-foreground',
                )}
              >
                <Icon size={16} aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
        </section>

        <section
          aria-labelledby="session-heading"
          className="rounded-xl border border-border bg-card p-5"
        >
          <h2 id="session-heading" className="text-sm font-semibold">
            Session
          </h2>
          <p className="mt-1 text-sm text-muted">
            Sign out of CollabDraw on this device.
          </p>
          <Button
            variant="outline"
            className="mt-4"
            disabled={leaving}
            onClick={() => void logout()}
          >
            <LogOut size={16} aria-hidden="true" />
            {leaving ? 'Signing out…' : 'Sign out'}
          </Button>
        </section>
      </div>
    </div>
  )
}
