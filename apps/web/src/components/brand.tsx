import { cn } from '@/lib/utils'

export function BrandMark({ className }: { className?: string }) {
  return (
    <img
      src={`${import.meta.env.BASE_URL}wedraw-icon.png`}
      alt=""
      className={cn('size-8 shrink-0 object-contain', className)}
    />
  )
}
