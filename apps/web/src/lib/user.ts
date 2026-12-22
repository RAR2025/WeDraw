import { currentUserResponseSchema } from '@collabdraw/shared'
import { useQuery } from '@tanstack/react-query'
import { useSession } from '@/auth/session'
import { apiJson } from './api'

export function useCurrentUser() {
  const { user } = useSession()
  return useQuery({
    queryKey: ['current-user', user?.uid],
    enabled: Boolean(user),
    retry: false,
    queryFn: ({ signal }) =>
      apiJson('/v1/users/me', currentUserResponseSchema, { signal }),
    select: (response) => response.data,
  })
}
