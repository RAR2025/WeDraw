import { useQuery } from '@tanstack/react-query'
import {
  Activity,
  CircleAlert,
  CircleCheck,
  Loader2,
  RefreshCw,
} from 'lucide-react'
import { lazy, Suspense } from 'react'
import { Link, Navigate, Route, Routes } from 'react-router'
import {
  AuthForm,
  ForgotPassword,
  RequireSession,
  ResetPassword,
} from './auth/screens'
import { useSession } from './auth/session'
import { Workspace } from './auth/workspace'
import { DashboardPage } from './dashboard/dashboard-page'
import { ExplorePage } from './dashboard/explore-page'
import { TrashPage } from './dashboard/trash-page'
import InvitePage from './invitations/invite-page'
import { AppShell } from './components/layout/app-shell'
import { AuthLayout } from './components/layout/auth-layout'
import { BrandMark } from './components/brand'
import { healthResponseSchema } from '@wedraw/shared'
import { Button } from '@/components/ui/button'
import GuestEditorPage from './editor/guest-editor-page'

const BoardEditorPage = lazy(() => import('./editor/board-editor-page'))

const apiBase = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '')

async function fetchHealth(signal: AbortSignal) {
  const response = await fetch(apiBase + '/health', {
    signal,
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error('API health check failed')
  return healthResponseSchema.parse(await response.json()).data
}

function HealthPanel() {
  const health = useQuery({
    queryKey: ['api-health'],
    queryFn: ({ signal }) =>
      fetchHealth(AbortSignal.any([signal, AbortSignal.timeout(5000)])),
    retry: false,
  })
  const checking = health.isFetching
  const failed = health.isError
  const StatusIcon = checking ? Activity : failed ? CircleAlert : CircleCheck
  return (
    <section
      aria-labelledby="api-heading"
      className="rounded-2xl border border-border bg-card p-5 sm:p-8"
    >
      <h2 id="api-heading" className="text-lg font-semibold">
        Backend API
      </h2>
      <p className="mt-1 text-sm text-muted">
        Live check against <code>/api/health</code>
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-5">
        <p role="status" className="flex items-center gap-2 font-medium">
          <StatusIcon
            aria-hidden="true"
            size={20}
            className={
              checking ? 'text-muted' : failed ? 'text-danger' : 'text-success'
            }
          />
          {checking
            ? 'Checking connection…'
            : failed
              ? 'API unavailable'
              : 'API connected'}
        </p>
        <Button
          variant="outline"
          aria-disabled={checking}
          onClick={() => {
            if (!checking) void health.refetch()
          }}
        >
          <RefreshCw aria-hidden="true" size={16} />
          Check again
        </Button>
      </div>
    </section>
  )
}

function StatusPage() {
  return (
    <div className="max-w-xl">
      <h1 className="mb-6 text-2xl font-semibold tracking-tight sm:text-3xl">
        Connection status
      </h1>
      <HealthPanel />
    </div>
  )
}

function LoadingScreen({ label }: { label: string }) {
  return (
    <div
      role="status"
      className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-background text-sm text-muted"
    >
      <BrandMark className="size-10" />
      <span className="flex items-center gap-2">
        <Loader2
          size={16}
          aria-hidden="true"
          className="animate-spin motion-reduce:animate-none"
        />
        {label}
      </span>
    </div>
  )
}

function HomeRedirect() {
  const { loading, user } = useSession()
  if (loading) return <GuestEditorPage />
  if (user) return <Navigate to="/dashboard" replace />
  return <GuestEditorPage />
}

function NotFoundPage() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-background p-6 text-center">
      <BrandMark className="size-10" />
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Page not found</h1>
        <p className="mt-1 text-sm text-muted">
          The page you’re looking for doesn’t exist or has moved.
        </p>
      </div>
      <Link
        to="/"
        className="text-sm font-medium text-primary underline-offset-4 hover:underline"
      >
        Back to WeDraw
      </Link>
    </div>
  )
}

export function App() {
  return (
    <Routes>
      <Route index element={<HomeRedirect />} />
      <Route
        path="/local"
        element={
          <Suspense fallback={<LoadingScreen label="Opening local canvas…" />}>
            <GuestEditorPage />
          </Suspense>
        }
      />
      <Route element={<AuthLayout />}>
        <Route path="/login" element={<AuthForm key="login" mode="login" />} />
        <Route
          path="/signup"
          element={<AuthForm key="signup" mode="register" />}
        />
        <Route
          path="/register"
          element={<AuthForm key="register" mode="register" />}
        />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/status" element={<StatusPage />} />
      </Route>
      <Route
        path="/board/:boardId"
        element={
          <Suspense fallback={<LoadingScreen label="Opening board…" />}>
            <BoardEditorPage />
          </Suspense>
        }
      />
      <Route
        path="/explore"
        element={
          <Suspense fallback={<LoadingScreen label="Loading public boards…" />}>
            <ExplorePage />
          </Suspense>
        }
      />
      <Route element={<RequireSession />}>
        <Route element={<AuthLayout />}>
          <Route path="/invite/:token" element={<InvitePage />} />
        </Route>
        <Route element={<AppShell />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route
            path="/favourites"
            element={<DashboardPage view="favourite" />}
          />
          <Route path="/shared" element={<DashboardPage view="shared" />} />
          <Route path="/trash" element={<TrashPage />} />
          <Route path="/workspace" element={<Workspace />} />
        </Route>
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
