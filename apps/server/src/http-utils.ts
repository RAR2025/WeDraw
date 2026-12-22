import type { Request, Response } from 'express'
import type { z } from 'zod'
import { boardIdSchema } from '@collabdraw/shared'
import { HttpError } from './http-error.js'

export function parseInput<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value)
  if (!result.success) {
    throw new HttpError(
      400,
      'INVALID_REQUEST',
      result.error.issues[0]?.message ?? 'Check the request and try again.',
    )
  }
  return result.data
}

export function boardIdFrom(req: Request) {
  const result = boardIdSchema.safeParse(req.params.boardId)
  if (!result.success) {
    throw new HttpError(400, 'INVALID_BOARD', 'Invalid board ID.')
  }
  return result.data
}

export function requestId(res: Response): string {
  return String(res.locals.requestId)
}
