import { Moon, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTheme } from './theme'

export function ThemeToggle({ compact = false }: { compact?: boolean } = {}) {
  const { resolved, toggle } = useTheme()
  const Icon = resolved === 'dark' ? Sun : Moon
  return (
    <Button
      variant="ghost"
      size={compact ? 'icon-sm' : 'icon'}
      className={compact ? 'size-8' : undefined}
      aria-label={
        resolved === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'
      }
      onClick={toggle}
    >
      <Icon size={compact ? 16 : 18} aria-hidden="true" />
    </Button>
  )
}
