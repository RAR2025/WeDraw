import {
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type FormEvent,
  type ReactNode,
} from 'react'
import {
  Link,
  Navigate,
  Outlet,
  useLocation,
  useSearchParams,
} from 'react-router'
import {
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  verifyPasswordResetCode,
} from 'firebase/auth'
import { Activity, Eye, EyeOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { browserAuth } from './firebase'
import { authErrorMessage, hasFirebaseCode } from './messages'
import { useSession } from './session'

function AuthFrame({
  title,
  description,
  children,
}: {
  title: string
  description: string
  children: ReactNode
}) {
  return (
    <div className="mx-auto w-full max-w-md">
      <div className="mb-6 sm:mb-8">
        <Link to="/local" className={linkStyle + ' mb-3 inline-block text-sm'}>
          ← Return to local canvas
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          {title}
        </h1>
        <p className="mt-2 text-pretty text-sm leading-relaxed text-muted sm:text-base">
          {description}
        </p>
      </div>
      <section
        aria-label={title}
        className="rounded-2xl border border-border bg-card p-5 shadow-xl shadow-black/10 sm:p-8"
      >
        {children}
      </section>
    </div>
  )
}

const fieldStyle =
  'w-full rounded-lg border border-border bg-background px-3 py-3 text-base text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring placeholder:text-muted/75'
const linkStyle =
  'rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring'

function Field({
  label,
  id,
  ...input
}: ComponentProps<'input'> & { label: string; id: string }) {
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <input id={id} className={fieldStyle} {...input} />
    </div>
  )
}

function PasswordField({ fresh }: { fresh?: boolean }) {
  const [visible, setVisible] = useState(false)
  const ToggleIcon = visible ? EyeOff : Eye
  return (
    <div className="space-y-2">
      <label htmlFor="password" className="block text-sm font-medium">
        {fresh ? 'New password' : 'Password'}
      </label>
      <div className="relative">
        <input
          id="password"
          name="password"
          className={fieldStyle + ' pr-12'}
          type={visible ? 'text' : 'password'}
          required
          minLength={fresh ? 6 : undefined}
          autoComplete={fresh ? 'new-password' : 'current-password'}
          aria-describedby={fresh ? 'password-hint' : undefined}
        />
        <button
          type="button"
          className="absolute right-1 top-1 flex size-10 items-center justify-center rounded-md text-muted hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring"
          aria-label={visible ? 'Hide password' : 'Show password'}
          onClick={() => setVisible(!visible)}
        >
          <ToggleIcon size={18} aria-hidden="true" />
        </button>
      </div>
      {fresh && (
        <p id="password-hint" className="text-xs text-muted">
          Use at least 6 characters.
        </p>
      )}
    </div>
  )
}

function ActivityLabel({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="flex items-center gap-2 text-sm text-muted">
      <Activity size={17} aria-hidden="true" />
      {children}
    </p>
  )
}

function Notice({ error, children }: { error?: boolean; children: ReactNode }) {
  return (
    <p
      role={error ? 'alert' : 'status'}
      className={
        'rounded-lg bg-background p-3 text-sm leading-relaxed ' +
        (error ? 'text-danger' : 'text-success')
      }
    >
      {children}
    </p>
  )
}

export function RequireSession() {
  const { loading, user } = useSession()
  const location = useLocation()
  if (loading) return <ActivityLabel>Restoring your session…</ActivityLabel>
  return user ? (
    <Outlet />
  ) : (
    <Navigate to="/login" state={{ from: location }} replace />
  )
}

type ReturnState = { from?: { pathname?: string; search?: string } } | null

function returnPath(state: unknown) {
  const from = (state as ReturnState)?.from
  if (!from?.pathname || !from.pathname.startsWith('/')) return '/dashboard'
  return from.pathname + (from.search ?? '')
}

export function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const { loading, user } = useSession()
  const location = useLocation()
  const [action, setAction] = useState<'email' | 'google' | null>(null)
  const busy = useRef(false)
  const [error, setError] = useState('')
  const register = mode === 'register'

  async function authenticate(
    kind: 'email' | 'google',
    form?: HTMLFormElement,
  ) {
    if (!browserAuth || busy.current) return
    busy.current = true
    setAction(kind)
    setError('')
    try {
      if (kind === 'google') {
        await signInWithPopup(browserAuth, new GoogleAuthProvider())
        return
      }
      const data = new FormData(form)
      const email = String(data.get('email') ?? '').trim()
      const password = String(data.get('password') ?? '')
      if (register)
        await createUserWithEmailAndPassword(browserAuth, email, password)
      else await signInWithEmailAndPassword(browserAuth, email, password)
    } catch (failure) {
      setError(authErrorMessage(failure))
    } finally {
      busy.current = false
      setAction(null)
    }
  }

  if (user) return <Navigate to={returnPath(location.state)} replace />

  return (
    <AuthFrame
      title={register ? 'Create your account' : 'Sign in to WeDraw'}
      description={
        register
          ? 'Use your email or Google account to get started.'
          : 'Use your email or Google account to continue.'
      }
    >
      {loading ? (
        <ActivityLabel>Restoring your session…</ActivityLabel>
      ) : !browserAuth ? (
        <Notice error>
          Sign-in is unavailable until Firebase is configured.
        </Notice>
      ) : (
        <div className="space-y-5">
          <Button
            variant="outline"
            className="w-full"
            disabled={Boolean(action)}
            onClick={() => void authenticate('google')}
          >
            {action === 'google'
              ? 'Connecting to Google…'
              : 'Continue with Google'}
          </Button>
          <div className="flex items-center gap-3 text-xs text-muted">
            <div className="h-px flex-1 bg-border" />
            or use email
            <div className="h-px flex-1 bg-border" />
          </div>
          <form
            className="space-y-4"
            aria-busy={Boolean(action)}
            onSubmit={(event) => {
              event.preventDefault()
              void authenticate('email', event.currentTarget)
            }}
          >
            <Field
              id="email"
              name="email"
              label="Email address"
              type="email"
              required
              autoComplete={register ? 'email' : 'username'}
            />
            <PasswordField fresh={register} />
            {!register && (
              <div className="text-right">
                <Link className={linkStyle + ' text-sm'} to="/forgot-password">
                  Forgot password?
                </Link>
              </div>
            )}
            {error && <Notice error>{error}</Notice>}
            <Button type="submit" className="w-full" disabled={Boolean(action)}>
              {action === 'email'
                ? register
                  ? 'Creating account…'
                  : 'Signing in…'
                : register
                  ? 'Create account'
                  : 'Sign in'}
            </Button>
          </form>
          <p className="border-t border-border pt-4 text-center text-sm text-muted">
            {register ? 'Already have an account? ' : 'New to WeDraw? '}
            <Link className={linkStyle} to={register ? '/login' : '/register'}>
              {register ? 'Sign in' : 'Create an account'}
            </Link>
          </p>
        </div>
      )}
    </AuthFrame>
  )
}

export function ForgotPassword() {
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!browserAuth || busy) return
    const email = String(
      new FormData(event.currentTarget).get('email') ?? '',
    ).trim()
    setError('')
    setSent(false)
    setBusy(true)
    try {
      await sendPasswordResetEmail(browserAuth, email)
      setSent(true)
    } catch (failure) {
      if (hasFirebaseCode(failure, 'auth/user-not-found')) setSent(true)
      else setError(authErrorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthFrame
      title="Forgot your password?"
      description="Enter the email address you use to sign in."
    >
      {browserAuth ? (
        <form
          className="space-y-4"
          aria-busy={busy}
          onSubmit={(event) => void submit(event)}
        >
          <Field
            id="email"
            name="email"
            label="Email address"
            type="email"
            required
            autoComplete="email"
          />
          {sent && (
            <Notice>
              If an account exists for that email, a password reset link is on
              its way.
            </Notice>
          )}
          {error && <Notice error>{error}</Notice>}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? 'Sending link…' : 'Send reset link'}
          </Button>
        </form>
      ) : (
        <Notice error>
          Sign-in is unavailable until Firebase is configured.
        </Notice>
      )}
      <Link className={linkStyle + ' mt-5 inline-block text-sm'} to="/login">
        Back to sign in
      </Link>
    </AuthFrame>
  )
}

export function ResetPassword() {
  const [params] = useSearchParams()
  const code =
    params.get('mode') === 'resetPassword' ? params.get('oobCode') : null
  const [verifiedCode, setVerifiedCode] = useState<string | null>(null)
  const [checking, setChecking] = useState(Boolean(code && browserAuth))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  useEffect(() => {
    if (!browserAuth || !code) return
    let active = true
    void verifyPasswordResetCode(browserAuth, code).then(
      () => {
        if (active) {
          setVerifiedCode(code)
          setChecking(false)
        }
      },
      (failure: unknown) => {
        if (active) {
          setError(authErrorMessage(failure))
          setChecking(false)
        }
      },
    )
    return () => {
      active = false
    }
  }, [code])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!browserAuth || !code || verifiedCode !== code || busy) return
    const password = String(
      new FormData(event.currentTarget).get('password') ?? '',
    )
    setBusy(true)
    setError('')
    try {
      await confirmPasswordReset(browserAuth, code, password)
      setDone(true)
    } catch (failure) {
      setError(authErrorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthFrame
      title="Reset your password"
      description="Choose a new password for your WeDraw account."
    >
      {done ? (
        <Notice>Your password was updated. You can sign in now.</Notice>
      ) : checking ? (
        <ActivityLabel>Checking your reset link…</ActivityLabel>
      ) : code && verifiedCode === code ? (
        <form
          className="space-y-4"
          aria-busy={busy}
          onSubmit={(event) => void submit(event)}
        >
          <PasswordField fresh />
          {error && <Notice error>{error}</Notice>}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? 'Updating password…' : 'Update password'}
          </Button>
        </form>
      ) : (
        <div className="space-y-3">
          <Notice error>
            {error || 'Open a valid password reset link to set a new password.'}
          </Notice>
          <Link className={linkStyle + ' text-sm'} to="/forgot-password">
            Request a new link
          </Link>
        </div>
      )}
      <Link className={linkStyle + ' mt-5 inline-block text-sm'} to="/login">
        Back to sign in
      </Link>
    </AuthFrame>
  )
}
