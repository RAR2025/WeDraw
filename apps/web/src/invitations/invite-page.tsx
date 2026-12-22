import { ArrowRight, Loader2, MailWarning, ShieldCheck } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { errorMessage } from '@/lib/api'
import { fullDate, roleLabel } from '@/lib/format'
import { useAcceptInvitation, useInvitationPreview } from '@/lib/sharing'

export default function InvitePage() {
  const { token = '' } = useParams()
  const navigate = useNavigate()
  const preview = useInvitationPreview(token)
  const accept = useAcceptInvitation(token)

  if (preview.isPending) {
    return (
      <div className="mx-auto w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-xl shadow-black/10">
        <p role="status" className="flex items-center gap-2 text-sm text-muted">
          <Loader2
            size={16}
            aria-hidden="true"
            className="animate-spin motion-reduce:animate-none"
          />
          Checking your invitation…
        </p>
      </div>
    )
  }

  if (preview.isError) {
    return (
      <div className="mx-auto w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-xl shadow-black/10">
        <span className="flex size-11 items-center justify-center rounded-full bg-danger/10 text-danger">
          <MailWarning size={20} aria-hidden="true" />
        </span>
        <h1 className="mt-4 text-xl font-semibold tracking-tight">
          This invitation can’t be used
        </h1>
        <p role="alert" className="mt-2 text-sm text-muted">
          {errorMessage(preview.error)}
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => void preview.refetch()}>
            Try again
          </Button>
          <Button onClick={() => void navigate('/dashboard')}>
            Go to dashboard
          </Button>
        </div>
      </div>
    )
  }

  const invitation = preview.data.data
  const inviter =
    invitation.inviter.displayName || invitation.inviter.email || 'A teammate'

  return (
    <div className="mx-auto w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-xl shadow-black/10">
      <span className="flex size-11 items-center justify-center rounded-full bg-primary-soft text-primary">
        <ShieldCheck size={20} aria-hidden="true" />
      </span>
      <h1 className="mt-4 text-2xl font-semibold tracking-tight">
        Join “{invitation.board.title}”
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        {inviter} invited you to collaborate as{' '}
        <strong className="text-foreground">
          {roleLabel(invitation.role)}
        </strong>
        .{' '}
        {invitation.role === 'EDITOR'
          ? 'You will be able to draw, comment, and edit the board.'
          : 'You will be able to open and export the board.'}
      </p>
      <p className="mt-3 text-xs text-muted">
        This invitation expires {fullDate(invitation.expiresAt)}.
      </p>
      {accept.isError && (
        <p
          role="alert"
          className="mt-4 rounded-lg bg-background p-3 text-sm text-danger"
        >
          {errorMessage(accept.error)}
        </p>
      )}
      <div className="mt-6 flex flex-wrap items-center gap-2">
        <Button
          disabled={accept.isPending}
          onClick={() =>
            accept.mutate(undefined, {
              onSuccess: (response) =>
                void navigate('/board/' + response.data.board.id),
            })
          }
        >
          {accept.isPending ? 'Joining…' : 'Accept invitation'}
          <ArrowRight size={16} aria-hidden="true" />
        </Button>
        <Link
          to="/dashboard"
          className="rounded-sm px-2 py-1 text-sm font-medium text-muted underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          Not now
        </Link>
      </div>
    </div>
  )
}
