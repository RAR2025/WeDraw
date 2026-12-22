import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return (
    <input
      className={cn(
        'min-h-11 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground outline-none transition-colors placeholder:text-muted/80 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-55',
        className,
      )}
      {...props}
    />
  )
}
