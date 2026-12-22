import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import { onAuthStateChanged, type User } from 'firebase/auth'
import { browserAuth } from './firebase'

type Session = { user: User | null; loading: boolean }
const SessionContext = createContext<Session>({ user: null, loading: true })

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>({
    user: null,
    loading: Boolean(browserAuth),
  })

  useEffect(() => {
    if (!browserAuth) return
    return onAuthStateChanged(browserAuth, (user) =>
      setSession({ user, loading: false }),
    )
  }, [])

  return (
    <SessionContext.Provider value={session}>
      {children}
    </SessionContext.Provider>
  )
}

export function useSession() {
  return useContext(SessionContext)
}
