import {
  commentListResponseSchema,
  commentResponseSchema,
  type CreateCommentRequest,
  type CreateReplyRequest,
  type UpdateCommentRequest,
} from '@wedraw/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiJson } from './api'

export const commentKeys = {
  list: (boardId: string) => ['boards', boardId, 'comments'] as const,
}

export function useBoardComments(boardId: string, enabled = true) {
  return useQuery({
    queryKey: commentKeys.list(boardId),
    queryFn: ({ signal }) =>
      apiJson(`/v1/boards/${boardId}/comments`, commentListResponseSchema, {
        signal,
        anonymous: true,
      }),
    enabled: Boolean(boardId) && enabled,
    refetchInterval: 10_000,
  })
}

export function useCreateComment(boardId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateCommentRequest) =>
      apiJson(`/v1/boards/${boardId}/comments`, commentResponseSchema, {
        method: 'POST',
        json: input,
      }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: commentKeys.list(boardId) }),
  })
}

export function useCreateReply(boardId: string, commentId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateReplyRequest) =>
      apiJson(
        `/v1/boards/${boardId}/comments/${commentId}/replies`,
        commentResponseSchema,
        { method: 'POST', json: input },
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: commentKeys.list(boardId) }),
  })
}

export function useSetCommentResolved(boardId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      commentId,
      resolved,
    }: UpdateCommentRequest & { commentId: string }) =>
      apiJson(
        `/v1/boards/${boardId}/comments/${commentId}`,
        commentResponseSchema,
        { method: 'PATCH', json: { resolved } },
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: commentKeys.list(boardId) }),
  })
}
