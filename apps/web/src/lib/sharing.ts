import {
  acceptInvitationResponseSchema,
  boardMemberListResponseSchema,
  boardMemberResponseSchema,
  boardResponseSchema,
  createdInvitationResponseSchema,
  invitationListResponseSchema,
  invitationPreviewResponseSchema,
  type AssignableBoardRole,
  type BoardAccess,
  type CreateInvitationRequest,
} from '@wedraw/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiJson, apiVoid } from './api'
import { boardKeys } from './boards'

export const sharingKeys = {
  members: (boardId: string) => ['sharing', boardId, 'members'] as const,
  invitations: (boardId: string) =>
    ['sharing', boardId, 'invitations'] as const,
  invitation: (token: string) => ['invitations', token] as const,
}

export function useBoardMembers(boardId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: sharingKeys.members(boardId ?? ''),
    queryFn: ({ signal }) =>
      apiJson(
        '/v1/boards/' + boardId + '/members',
        boardMemberListResponseSchema,
        {
          signal,
        },
      ),
    enabled: Boolean(boardId) && enabled,
  })
}

export function useBoardInvitations(
  boardId: string | undefined,
  enabled = true,
) {
  return useQuery({
    queryKey: sharingKeys.invitations(boardId ?? ''),
    queryFn: ({ signal }) =>
      apiJson(
        '/v1/boards/' + boardId + '/invitations',
        invitationListResponseSchema,
        { signal },
      ),
    enabled: Boolean(boardId) && enabled,
  })
}

export function useCreateInvitation(boardId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateInvitationRequest) =>
      apiJson(
        '/v1/boards/' + boardId + '/invitations',
        createdInvitationResponseSchema,
        { method: 'POST', json: input },
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: sharingKeys.invitations(boardId),
      }),
  })
}

export function useRevokeInvitation(boardId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (invitationId: string) =>
      apiVoid('/v1/boards/' + boardId + '/invitations/' + invitationId, {
        method: 'DELETE',
      }),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: sharingKeys.invitations(boardId),
      }),
  })
}

export function useUpdateBoardAccess(boardId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (access: BoardAccess) =>
      apiJson('/v1/boards/' + boardId + '/access', boardResponseSchema, {
        method: 'PATCH',
        json: { access },
      }),
    onSuccess: (board) => {
      queryClient.setQueryData(boardKeys.detail(boardId), board)
      void queryClient.invalidateQueries({ queryKey: boardKeys.all })
    },
  })
}

export function useUpdateMemberRole(boardId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      userId,
      role,
    }: {
      userId: string
      role: AssignableBoardRole
    }) =>
      apiJson(
        '/v1/boards/' + boardId + '/members/' + userId,
        boardMemberResponseSchema,
        { method: 'PATCH', json: { role } },
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: sharingKeys.members(boardId),
      })
      void queryClient.invalidateQueries({ queryKey: boardKeys.all })
    },
  })
}

export function useRemoveMember(boardId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (userId: string) =>
      apiVoid('/v1/boards/' + boardId + '/members/' + userId, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: sharingKeys.members(boardId),
      })
      void queryClient.invalidateQueries({ queryKey: boardKeys.all })
    },
  })
}

export function useLeaveBoard(boardId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () =>
      apiVoid('/v1/boards/' + boardId + '/leave', { method: 'POST' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: sharingKeys.members(boardId),
      })
      void queryClient.invalidateQueries({ queryKey: boardKeys.all })
    },
  })
}

export function useInvitationPreview(token: string) {
  return useQuery({
    queryKey: sharingKeys.invitation(token),
    queryFn: ({ signal }) =>
      apiJson('/v1/invitations/' + token, invitationPreviewResponseSchema, {
        signal,
      }),
    retry: false,
  })
}

export function useAcceptInvitation(token: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () =>
      apiJson('/v1/invitations/accept', acceptInvitationResponseSchema, {
        method: 'POST',
        json: { token },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: boardKeys.all })
    },
  })
}
