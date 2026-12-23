export type BoardAccessMode = 'PRIVATE' | 'LINK' | 'PUBLIC'

export type BoardAccessEvent =
  | {
      type: 'access-changed'
      boardId: string
      userId?: string
      access?: BoardAccessMode
    }
  | { type: 'document-changed'; boardId: string }

type Listener = (event: BoardAccessEvent) => void

export type BoardAccessEvents = {
  notify: (event: BoardAccessEvent) => void
  subscribe: (listener: Listener) => () => void
}

export function createBoardAccessEvents(): BoardAccessEvents {
  const listeners = new Set<Listener>()
  return {
    notify(event) {
      for (const listener of listeners) listener(event)
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}
