import {
  boardVersionListResponseSchema,
  boardVersionResponseSchema,
  restoreVersionResponseSchema,
  type CreateVersionRequest,
} from '@wedraw/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiBytes, apiJson } from './api'

export const versionKeys = {
  list: (boardId: string) => ['boards', boardId, 'versions'] as const,
  state: (boardId: string, versionId: string) =>
    ['boards', boardId, 'versions', versionId, 'state'] as const,
}

export function useBoardVersions(boardId: string, enabled = true) {
  return useQuery({
    queryKey: versionKeys.list(boardId),
    queryFn: ({ signal }) =>
      apiJson(
        `/v1/boards/${boardId}/versions`,
        boardVersionListResponseSchema,
        {
          signal,
          anonymous: true,
        },
      ),
    enabled: Boolean(boardId) && enabled,
  })
}

export function useBoardVersionState(
  boardId: string,
  versionId: string | null,
  enabled = true,
) {
  return useQuery({
    queryKey: versionKeys.state(boardId, versionId ?? ''),
    queryFn: ({ signal }) =>
      apiBytes(`/v1/boards/${boardId}/versions/${versionId}/state`, {
        signal,
        anonymous: true,
      }),
    enabled: Boolean(boardId && versionId) && enabled,
  })
}

export function useCreateBoardVersion(boardId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateVersionRequest) =>
      apiJson(`/v1/boards/${boardId}/versions`, boardVersionResponseSchema, {
        method: 'POST',
        json: input,
      }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: versionKeys.list(boardId) }),
  })
}

export function useRestoreBoardVersion(boardId: string) {
  return useMutation({
    mutationFn: (versionId: string) =>
      apiJson(
        `/v1/boards/${boardId}/versions/${versionId}/restore`,
        restoreVersionResponseSchema,
        { method: 'POST' },
      ),
  })
}
