import { useEffect } from 'react'
import { uploadBoardThumbnail } from '@/lib/thumbnails'
import type { DocumentAdapter } from './document-adapter'
import { renderThumbnailPng } from './export-renderer'

const SIZES = [
  { width: 480, height: 300 },
  { width: 360, height: 225 },
  { width: 240, height: 150 },
]

async function renderWithinLimit(
  elements: ReturnType<DocumentAdapter['getSnapshot']>,
) {
  let blob: Blob | null = null
  for (const size of SIZES) {
    blob = await renderThumbnailPng(elements, size)
    if (blob.size <= 240 * 1024) return blob
  }
  return blob && blob.size <= 256 * 1024 ? blob : null
}

export function useBoardThumbnailSync(
  boardId: string,
  document: DocumentAdapter | undefined,
  enabled: boolean,
) {
  useEffect(() => {
    if (!document || !enabled) return
    let timer: ReturnType<typeof setTimeout> | undefined
    let cancelled = false
    let busy = false
    let dirty = false

    async function upload() {
      if (cancelled || busy) return
      busy = true
      try {
        const blob = await renderWithinLimit(document!.getSnapshot())
        if (!blob || cancelled) return
        await uploadBoardThumbnail(boardId, blob)
      } catch {
        // Thumbnail updates are best effort and never interrupt editing.
      } finally {
        busy = false
        if (dirty && !cancelled) {
          dirty = false
          schedule()
        }
      }
    }

    function schedule() {
      dirty = true
      if (busy) return
      clearTimeout(timer)
      timer = setTimeout(() => {
        dirty = false
        void upload()
      }, 1200)
    }

    schedule()
    const unsubscribe = document.subscribe(schedule)
    return () => {
      cancelled = true
      clearTimeout(timer)
      unsubscribe()
    }
  }, [boardId, document, enabled])
}
