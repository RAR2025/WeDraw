import { CircleAlert, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export function ErrorState({
  message,
  onRetry,
  className,
}: {
  message: string
  onRetry: () => void
  className?: string
}) {
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center rounded-xl border border-border bg-card px-6 py-8 text-center',
        className,
      )}
    >
      <span className="mb-3 flex size-11 items-center justify-center rounded-full bg-danger/10 text-danger">
        <CircleAlert size={20} aria-hidden="true" />
      </span>
      <p className="text-sm font-medium">Something went wrong</p>
      <p className="mt-1 max-w-sm text-sm text-muted">{message}</p>
      <Button variant="outline" className="mt-4" onClick={onRetry}>
        <RefreshCw size={16} aria-hidden="true" />
        Try again
      </Button>
    </div>
  )
}
