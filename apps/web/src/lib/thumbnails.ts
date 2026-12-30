import { apiSend } from './api'

const MAX_THUMBNAIL_BYTES = 256 * 1024

export async function uploadBoardThumbnail(boardId: string, png: Blob) {
  if (png.type !== 'image/png') throw new Error('Thumbnail must be PNG')
  if (png.size === 0 || png.size > MAX_THUMBNAIL_BYTES)
    throw new Error('Thumbnail is too large')
  await apiSend('/v1/boards/' + boardId + '/thumbnail', {
    method: 'PUT',
    body: png,
    contentType: 'image/png',
  })
}
