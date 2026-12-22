import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { signOut } from 'firebase/auth'
import { ChevronDown, LogOut, UserRound } from 'lucide-react'
import { useNavigate } from 'react-router'
import { browserAuth } from '@/auth/firebase'
import { useSession } from '@/auth/session'
import { Avatar } from '@/components/ui/avatar'
import { Menu } from '@/components/ui/menu'
import { useToast } from '@/components/ui/toast'
import { useCurrentUser } from '@/lib/user'

export function ProfileMenu() {
  const { user } = useSession()
  const profile = useCurrentUser()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const [leaving, setLeaving] = useState(false)

  const name =
    profile.data?.displayName ||
    user?.displayName ||
    user?.email ||
    'Your account'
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
    <Menu
      label="Account menu"
      triggerClassName="flex items-center gap-2 rounded-lg p-1 pr-2 outline-none transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring"
      header={
        <div className="flex items-center gap-2.5">
          <Avatar name={name} />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{name}</p>
            {secondaryEmail && (
              <p className="truncate text-xs text-muted">{secondaryEmail}</p>
            )}
          </div>
        </div>
      }
      trigger={
        <>
          <Avatar name={name} className="size-8" />
          <span className="hidden max-w-36 truncate text-sm font-medium sm:block">
            {name}
          </span>
          <ChevronDown
            size={15}
            aria-hidden="true"
            className="hidden text-muted sm:block"
          />
        </>
      }
      items={[
        {
          label: 'Account settings',
          icon: UserRound,
          onSelect: () => void navigate('/workspace'),
        },
        {
          label: leaving ? 'Signing out…' : 'Sign out',
          icon: LogOut,
          tone: 'danger',
          onSelect: () => void logout(),
        },
      ]}
    />
  )
}
