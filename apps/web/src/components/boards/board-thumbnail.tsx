import { useEffect, useState, type ReactNode } from 'react'
import { apiBlob } from '@/lib/api'
import { cn } from '@/lib/utils'

export function BoardThumbnail({
  boardId,
  hasThumbnail,
  thumbnailUpdatedAt,
  disabled = false,
  fallback,
  alt = '',
  className,
}: {
  boardId: string
  hasThumbnail: boolean
  thumbnailUpdatedAt: string | null
  disabled?: boolean
  fallback: ReactNode
  alt?: string
  className?: string
}) {
  const key = boardId + ':' + (thumbnailUpdatedAt ?? '')
  const [state, setState] = useState<{
    key: string
    url: string | null
  }>({ key: '', url: null })

  useEffect(() => {
    if (!hasThumbnail || disabled) return
    let cancelled = false
    let objectUrl: string | null = null
    setState({ key, url: null })
    apiBlob('/v1/boards/' + boardId + '/thumbnail', { anonymous: true })
      .then((blob) => {
        if (cancelled) return
        objectUrl = URL.createObjectURL(blob)
        setState({ key, url: objectUrl })
      })
      .catch(() => {
        if (!cancelled) setState({ key, url: null })
      })
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [boardId, hasThumbnail, disabled, key])

  const current = state.key === key ? state.url : null
  return (
    <div
      className={cn(
        'relative aspect-[16/10] overflow-hidden bg-secondary/30',
        className,
      )}
    >
      {current ? (
        <img
          src={current}
          alt={alt}
          className="absolute inset-0 size-full object-cover"
        />
      ) : (
        fallback
      )}
    </div>
  )
}
