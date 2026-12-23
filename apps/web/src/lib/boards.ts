import {
  boardListQuerySchema,
  boardListResponseSchema,
  boardResponseSchema,
  publicBoardListQuerySchema,
  publicBoardListResponseSchema,
  type BoardListQueryInput,
  type BoardSummary,
  type CreateBoardRequest,
  type PublicBoardListQueryInput,
} from '@wedraw/shared'
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { apiJson, apiVoid } from './api'

export const boardKeys = {
  all: ['boards'] as const,
  list: (query: BoardListQueryInput) => ['boards', 'list', query] as const,
  infinite: (query: BoardListQueryInput) =>
    ['boards', 'infinite', query] as const,
  detail: (boardId: string) => ['boards', 'detail', boardId] as const,
}

function boardsPath(query: BoardListQueryInput) {
  const value = boardListQuerySchema.parse(query)
  const params = new URLSearchParams({
    filter: value.filter,
    sort: value.sort,
    page: String(value.page),
    pageSize: String(value.pageSize),
  })
  if (value.search) params.set('search', value.search)
  if (value.order) params.set('order', value.order)
  return '/v1/boards?' + params.toString()
}

export function useBoards(query: BoardListQueryInput, enabled = true) {
  return useQuery({
    queryKey: boardKeys.list(query),
    queryFn: ({ signal }) =>
      apiJson(boardsPath(query), boardListResponseSchema, { signal }),
    placeholderData: keepPreviousData,
    enabled,
  })
}

export function useInfiniteBoards(query: BoardListQueryInput, enabled = true) {
  return useInfiniteQuery({
    queryKey: boardKeys.infinite(query),
    queryFn: ({ pageParam, signal }) =>
      apiJson(
        boardsPath({ ...query, page: pageParam }),
        boardListResponseSchema,
        { signal },
      ),
    initialPageParam: 1,
    getNextPageParam: (last) =>
      last.data.page < last.data.totalPages ? last.data.page + 1 : undefined,
    enabled,
  })
}

export function useBoard(boardId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: boardKeys.detail(boardId ?? ''),
    queryFn: ({ signal }) =>
      apiJson('/v1/boards/' + boardId, boardResponseSchema, {
        signal,
        anonymous: true,
      }),
    enabled: Boolean(boardId) && enabled,
  })
}

function publicBoardsPath(query: PublicBoardListQueryInput) {
  const value = publicBoardListQuerySchema.parse(query)
  const params = new URLSearchParams({
    page: String(value.page),
    pageSize: String(value.pageSize),
  })
  if (value.search) params.set('search', value.search)
  return '/v1/public/boards?' + params.toString()
}

export function usePublicBoards(query: PublicBoardListQueryInput) {
  return useQuery({
    queryKey: ['boards', 'public', query],
    queryFn: ({ signal }) =>
      apiJson(publicBoardsPath(query), publicBoardListResponseSchema, {
        signal,
        anonymous: true,
      }),
    placeholderData: keepPreviousData,
  })
}

function useBoardInvalidation() {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: boardKeys.all })
}

export function useCreateBoard() {
  const queryClient = useQueryClient()
  const invalidate = useBoardInvalidation()
  return useMutation({
    mutationFn: (input: CreateBoardRequest) =>
      apiJson('/v1/boards', boardResponseSchema, {
        method: 'POST',
        json: input,
      }),
    onSuccess: (board) => {
      queryClient.setQueryData(boardKeys.detail(board.data.id), board)
      void invalidate()
    },
  })
}

export function useRenameBoard() {
  const invalidate = useBoardInvalidation()
  return useMutation({
    mutationFn: ({ boardId, title }: { boardId: string; title: string }) =>
      apiJson('/v1/boards/' + boardId, boardResponseSchema, {
        method: 'PATCH',
        json: { title },
      }),
    onSuccess: () => void invalidate(),
  })
}

export function useDuplicateBoard() {
  const invalidate = useBoardInvalidation()
  return useMutation({
    mutationFn: (boardId: string) =>
      apiJson('/v1/boards/' + boardId + '/duplicate', boardResponseSchema, {
        method: 'POST',
      }),
    onSuccess: () => void invalidate(),
  })
}

export function useDeleteBoard() {
  const invalidate = useBoardInvalidation()
  return useMutation({
    mutationFn: (boardId: string) =>
      apiVoid('/v1/boards/' + boardId, { method: 'DELETE' }),
    onSuccess: () => void invalidate(),
  })
}

export function usePermanentDeleteBoards() {
  const invalidate = useBoardInvalidation()
  return useMutation({
    mutationFn: (boardIds: string[]) =>
      apiVoid('/v1/boards/trash/permanent-delete', {
        method: 'POST',
        json: { boardIds },
      }),
    onSuccess: () => void invalidate(),
  })
}

export function useRestoreBoard() {
  const invalidate = useBoardInvalidation()
  return useMutation({
    mutationFn: (boardId: string) =>
      apiJson('/v1/boards/' + boardId + '/restore', boardResponseSchema, {
        method: 'POST',
      }),
    onSuccess: () => void invalidate(),
  })
}

export function useFavouriteBoard() {
  const invalidate = useBoardInvalidation()
  return useMutation({
    mutationFn: ({
      boardId,
      favourite,
    }: {
      boardId: string
      favourite: boolean
    }) =>
      apiJson('/v1/boards/' + boardId + '/favourite', boardResponseSchema, {
        method: 'PUT',
        json: { favourite },
      }),
    onSuccess: () => void invalidate(),
  })
}

export function flattenBoards(pages: { data: { items: BoardSummary[] } }[]) {
  return pages.flatMap((page) => page.data.items)
}
