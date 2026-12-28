import { apiErrorSchema } from '@wedraw/shared'
import { browserAuth } from '@/auth/firebase'

const apiBase = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '')

export class ApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

type ResponseSchema<T> = {
  safeParse: (value: unknown) => { success: true; data: T } | { success: false }
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  json?: unknown
  signal?: AbortSignal
  anonymous?: boolean
}

async function authorizedFetch(path: string, options: RequestOptions) {
  const user = browserAuth?.currentUser
  if (!user && !options.anonymous)
    throw new ApiError(401, 'AUTH_REQUIRED', 'Sign in to continue.')
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (user) headers.Authorization = 'Bearer ' + (await user.getIdToken())
  const init: RequestInit = {
    method: options.method ?? 'GET',
    headers,
  }
  if (options.json !== undefined) {
    headers['Content-Type'] = 'application/json'
    init.body = JSON.stringify(options.json)
  }
  if (options.signal) init.signal = options.signal
  return fetch(apiBase + path, init)
}

async function readError(response: Response) {
  const body: unknown = await response.json().catch(() => null)
  const parsed = apiErrorSchema.safeParse(body)
  if (parsed.success) {
    return new ApiError(
      response.status,
      parsed.data.error.code,
      parsed.data.error.message,
    )
  }
  return new ApiError(
    response.status,
    'REQUEST_FAILED',
    response.status === 401
      ? 'Your session expired. Sign in again.'
      : 'Something went wrong. Try again.',
  )
}

export async function apiJson<T>(
  path: string,
  schema: ResponseSchema<T>,
  options: RequestOptions = {},
): Promise<T> {
  const response = await authorizedFetch(path, options)
  if (!response.ok) throw await readError(response)
  const parsed = schema.safeParse(await response.json())
  if (!parsed.success) {
    throw new ApiError(
      response.status,
      'INVALID_RESPONSE',
      'The server returned an unexpected response.',
    )
  }
  return parsed.data
}

export async function apiVoid(
  path: string,
  options: RequestOptions = {},
): Promise<void> {
  const response = await authorizedFetch(path, options)
  if (!response.ok) throw await readError(response)
}


type BinaryOptions = {
  method?: 'GET' | 'PUT' | 'POST'
  body?: BodyInit
  contentType?: string
  signal?: AbortSignal
  anonymous?: boolean
}

async function authorizedBinaryFetch(path: string, options: BinaryOptions) {
  const user = browserAuth?.currentUser
  if (!user && !options.anonymous)
    throw new ApiError(401, 'AUTH_REQUIRED', 'Sign in to continue.')
  const headers: Record<string, string> = { Accept: '*/*' }
  if (user) headers.Authorization = 'Bearer ' + (await user.getIdToken())
  if (options.contentType) headers['Content-Type'] = options.contentType
  const init: RequestInit = {
    method: options.method ?? 'GET',
    headers,
  }
  if (options.body !== undefined) init.body = options.body
  if (options.signal) init.signal = options.signal
  return fetch(apiBase + path, init)
}

export async function apiBlob(
  path: string,
  options: BinaryOptions = {},
): Promise<Blob> {
  const response = await authorizedBinaryFetch(path, options)
  if (!response.ok) throw await readError(response)
  return response.blob()
}

export async function apiBytes(
  path: string,
  options: BinaryOptions = {},
): Promise<Uint8Array> {
  const response = await authorizedBinaryFetch(path, options)
  if (!response.ok) throw await readError(response)
  return new Uint8Array(await response.arrayBuffer())
}

export async function apiSend(
  path: string,
  options: BinaryOptions,
): Promise<void> {
  const response = await authorizedBinaryFetch(path, options)
  if (!response.ok) throw await readError(response)
}

export function errorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : 'Something went wrong. Try again.'
}
