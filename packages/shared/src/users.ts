import { z } from 'zod'

export const currentUserResponseSchema = z.object({
  data: z.object({
    id: z.uuid(),
    email: z.string().nullable(),
    displayName: z.string().nullable(),
  }),
  requestId: z.uuid(),
})

export type CurrentUserResponse = z.infer<typeof currentUserResponseSchema>
export type CurrentUser = CurrentUserResponse['data']
