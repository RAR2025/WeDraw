import { useId, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import {
  Check,
  Copy,
  Globe,
  Link2,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Trash2,
  UserMinus,
  Users,
} from 'lucide-react'
import {
  boardAccessDescriptions,
  type AssignableBoardRole,
  type BoardAccess,
  type BoardMember,
  type BoardSummary,
  type InvitationSummary,
} from '@wedraw/shared'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useToast } from '@/components/ui/toast'
import { errorMessage } from '@/lib/api'
import { fullDate, relativeTime, roleLabel } from '@/lib/format'
import {
  useBoardInvitations,
  useBoardMembers,
  useCreateInvitation,
  useLeaveBoard,
  useRemoveMember,
  useRevokeInvitation,
  useUpdateBoardAccess,
  useUpdateMemberRole,
} from '@/lib/sharing'
import { cn } from '@/lib/utils'

const roleDescriptions: Record<AssignableBoardRole, string> = {
  EDITOR: 'Editors can draw, comment, and edit the board.',
  VIEWER: 'Viewers can open and export the board, but cannot make changes.',
}

const expiryOptions = [
  { value: 24, label: '1 day' },
  { value: 168, label: '7 days' },
  { value: 720, label: '30 days' },
]

const selectClass =
  'min-h-9 rounded-lg border border-border bg-card px-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-55'

function memberName(member: BoardMember) {
  return member.displayName || member.email || 'Board member'
}

function statusLabel(invitation: InvitationSummary) {
  if (invitation.status === 'PENDING') return 'Pending'
  if (invitation.status === 'ACCEPTED') return 'Accepted'
  if (invitation.status === 'REVOKED') return 'Revoked'
  return 'Expired'
}

const accessOptions: {
  value: BoardAccess
  label: string
  icon: typeof Lock
}[] = [
  { value: 'PRIVATE', label: 'Private', icon: Lock },
  { value: 'LINK', label: 'Anyone with the link', icon: Link2 },
  { value: 'PUBLIC', label: 'Public', icon: Globe },
]

function GeneralAccess({ board }: { board: BoardSummary }) {
  const update = useUpdateBoardAccess(board.id)
  const { showToast } = useToast()
  const [copied, setCopied] = useState(false)
  const boardUrl = new URL('/board/' + board.id, window.location.origin).toString()

  async function copy() {
    try {
      await navigator.clipboard.writeText(boardUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      showToast('Could not copy the link. Select it and copy manually.', 'error')
    }
  }

  return (
    <section aria-labelledby="share-access-heading" className="space-y-3">
      <div className="flex items-center gap-2">
        <Globe size={16} aria-hidden="true" className="text-muted" />
        <h3 id="share-access-heading" className="text-sm font-semibold">
          General access
        </h3>
      </div>
      <fieldset className="space-y-2">
        <legend className="sr-only">Who can open this board</legend>
        {accessOptions.map(({ value, label, icon: Icon }) => (
          <label
            key={value}
            className={cn(
              'flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors',
              board.access === value
                ? 'border-primary/60 bg-primary-soft/40'
                : 'border-border hover:bg-secondary/60',
            )}
          >
            <input
              type="radio"
              name={'board-access-' + board.id}
              value={value}
              checked={board.access === value}
              disabled={update.isPending}
              onChange={() =>
                update.mutate(value, {
                  onSuccess: () => showToast('Board access updated'),
                  onError: (error) => showToast(errorMessage(error), 'error'),
                })
              }
              className="mt-1 accent-primary"
            />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 text-sm font-medium">
                <Icon size={14} aria-hidden="true" />
                {label}
              </span>
              <span className="mt-0.5 block text-xs leading-relaxed text-muted">
                {boardAccessDescriptions[value]}
              </span>
            </span>
            {update.isPending && update.variables === value && (
              <Loader2
                size={16}
                aria-hidden="true"
                className="mt-1 animate-spin text-muted motion-reduce:animate-none"
              />
            )}
          </label>
        ))}
      </fieldset>
      <div className="flex gap-2">
        <Input
          readOnly
          value={boardUrl}
          aria-label="Board link"
          className="font-mono text-xs"
          onFocus={(event) => event.currentTarget.select()}
        />
        <Button
          variant="outline"
          onClick={() => void copy()}
          aria-label="Copy board link"
        >
          {copied ? (
            <Check size={16} aria-hidden="true" />
          ) : (
            <Copy size={16} aria-hidden="true" />
          )}
          <span className="hidden sm:inline">{copied ? 'Copied' : 'Copy'}</span>
        </Button>
      </div>
    </section>
  )
}

function InviteForm({ boardId }: { boardId: string }) {
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<AssignableBoardRole>('EDITOR')
  const [expiresInHours, setExpiresInHours] = useState(168)
  const [created, setCreated] = useState<{
    inviteUrl: string
    email: string | null
  } | null>(null)
  const [copied, setCopied] = useState(false)
  const create = useCreateInvitation(boardId)
  const { showToast } = useToast()
  const roleId = useId()
  const emailId = useId()
  const expiryId = useId()

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      showToast(
        'Could not copy the link. Select it and copy manually.',
        'error',
      )
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = email.trim()
    create.mutate(
      {
        email: trimmed || undefined,
        role,
        expiresInHours,
      },
      {
        onSuccess: (response) => {
          setCreated({
            inviteUrl: response.data.inviteUrl,
            email: response.data.invitation.email,
          })
          setEmail('')
          showToast(
            response.data.invitation.email
              ? 'Invitation email sent'
              : 'Invitation link created',
          )
        },
        onError: (error) => showToast(errorMessage(error), 'error'),
      },
    )
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="space-y-1.5">
        <label htmlFor={emailId} className="block text-sm font-medium">
          Invite by email
        </label>
        <Input
          id={emailId}
          type="email"
          value={email}
          maxLength={320}
          placeholder="teammate@example.com (optional)"
          autoComplete="email"
          onChange={(event) => setEmail(event.target.value)}
          aria-describedby={emailId + '-hint'}
        />
        <p id={emailId + '-hint'} className="text-xs text-muted">
          Leave this empty to create a link anyone with an account can use.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor={roleId} className="block text-sm font-medium">
            Role
          </label>
          <select
            id={roleId}
            className={selectClass + ' w-full'}
            value={role}
            onChange={(event) =>
              setRole(event.target.value as AssignableBoardRole)
            }
            aria-describedby={roleId + '-description'}
          >
            <option value="EDITOR">Editor</option>
            <option value="VIEWER">Viewer</option>
          </select>
          <p id={roleId + '-description'} className="text-xs text-muted">
            {roleDescriptions[role]}
          </p>
        </div>
        <div className="space-y-1.5">
          <label htmlFor={expiryId} className="block text-sm font-medium">
            Invitation expires
          </label>
          <select
            id={expiryId}
            className={selectClass + ' w-full'}
            value={expiresInHours}
            onChange={(event) => setExpiresInHours(Number(event.target.value))}
          >
            {expiryOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <p className="text-xs text-muted">
            Expired links stop working until a new one is created.
          </p>
        </div>
      </div>
      <Button
        type="submit"
        disabled={create.isPending}
        className="w-full sm:w-auto"
      >
        {create.isPending ? (
          <Loader2
            size={16}
            aria-hidden="true"
            className="animate-spin motion-reduce:animate-none"
          />
        ) : email.trim() ? (
          <Mail size={16} aria-hidden="true" />
        ) : (
          <Link2 size={16} aria-hidden="true" />
        )}
        {create.isPending
          ? 'Creating invitation…'
          : email.trim()
            ? 'Send invitation'
            : 'Create invitation link'}
      </Button>
      {created && (
        <div className="rounded-xl border border-border bg-secondary/50 p-3">
          <p className="text-sm font-medium">
            {created.email
              ? `Invitation ready for ${created.email}`
              : 'Invitation link ready'}
          </p>
          <div className="mt-2 flex gap-2">
            <Input
              readOnly
              value={created.inviteUrl}
              aria-label="Invitation link"
              className="font-mono text-xs"
              onFocus={(event) => event.currentTarget.select()}
            />
            <Button
              variant="outline"
              onClick={() => void copy(created.inviteUrl)}
              aria-label="Copy invitation link"
            >
              {copied ? (
                <Check size={16} aria-hidden="true" />
              ) : (
                <Copy size={16} aria-hidden="true" />
              )}
              <span className="hidden sm:inline">
                {copied ? 'Copied' : 'Copy'}
              </span>
            </Button>
          </div>
          <p aria-live="polite" className="sr-only">
            {copied ? 'Invitation link copied' : ''}
          </p>
        </div>
      )}
    </form>
  )
}

function MemberList({ board }: { board: BoardSummary }) {
  const members = useBoardMembers(board.id)
  const update = useUpdateMemberRole(board.id)
  const remove = useRemoveMember(board.id)
  const leave = useLeaveBoard(board.id)
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null)
  const [confirmLeave, setConfirmLeave] = useState(false)
  const { showToast } = useToast()
  const navigate = useNavigate()

  return (
    <section aria-labelledby="share-members-heading" className="space-y-3">
      <div className="flex items-center gap-2">
        <Users size={16} aria-hidden="true" className="text-muted" />
        <h3 id="share-members-heading" className="text-sm font-semibold">
          People with access
        </h3>
      </div>
      {members.isPending ? (
        <p role="status" className="text-sm text-muted">
          Loading board members…
        </p>
      ) : members.isError ? (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-danger">
            {errorMessage(members.error)}
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void members.refetch()}
          >
            Try again
          </Button>
        </div>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {members.data.data.items.map((member) => (
            <li
              key={member.userId}
              className="flex flex-wrap items-center gap-2 px-3 py-2.5"
            >
              <Avatar name={memberName(member)} className="size-8 text-xs" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {memberName(member)}
                </p>
                {member.email && member.email !== member.displayName && (
                  <p className="truncate text-xs text-muted">{member.email}</p>
                )}
              </div>
              {member.isOwner ? (
                <span className="flex items-center gap-1 rounded-full border border-border bg-secondary px-2 py-1 text-xs font-medium">
                  <ShieldCheck size={13} aria-hidden="true" />
                  Owner
                </span>
              ) : board.isOwner ? (
                <div className="flex items-center gap-1.5">
                  <label htmlFor={'role-' + member.userId} className="sr-only">
                    Role for {memberName(member)}
                  </label>
                  <select
                    id={'role-' + member.userId}
                    className={selectClass}
                    value={member.role}
                    disabled={update.isPending}
                    onChange={(event) =>
                      update.mutate(
                        {
                          userId: member.userId,
                          role: event.target.value as AssignableBoardRole,
                        },
                        {
                          onSuccess: () => showToast('Member role updated'),
                          onError: (error) =>
                            showToast(errorMessage(error), 'error'),
                        },
                      )
                    }
                  >
                    <option value="EDITOR">Editor</option>
                    <option value="VIEWER">Viewer</option>
                  </select>
                  {confirmRemove === member.userId ? (
                    <span className="flex items-center gap-1">
                      <Button
                        variant="danger"
                        size="sm"
                        disabled={remove.isPending}
                        onClick={() =>
                          remove.mutate(member.userId, {
                            onSuccess: () => {
                              setConfirmRemove(null)
                              showToast('Member removed')
                            },
                            onError: (error) =>
                              showToast(errorMessage(error), 'error'),
                          })
                        }
                      >
                        Remove
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setConfirmRemove(null)}
                      >
                        Cancel
                      </Button>
                    </span>
                  ) : (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={'Remove ' + memberName(member)}
                      onClick={() => setConfirmRemove(member.userId)}
                    >
                      <UserMinus size={16} aria-hidden="true" />
                    </Button>
                  )}
                </div>
              ) : (
                <span className="rounded-full border border-border bg-secondary px-2 py-1 text-xs font-medium text-muted">
                  {roleLabel(member.role)}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {!board.isOwner && (
        <div className="rounded-xl border border-border p-3">
          {confirmLeave ? (
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm">Leave this board?</p>
              <Button
                variant="danger"
                size="sm"
                disabled={leave.isPending}
                onClick={() =>
                  leave.mutate(undefined, {
                    onSuccess: () => {
                      setConfirmLeave(false)
                      showToast('You left the board')
                      void navigate('/dashboard')
                    },
                    onError: (error) => showToast(errorMessage(error), 'error'),
                  })
                }
              >
                Leave board
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setConfirmLeave(false)}
              >
                Cancel
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-muted">
                You can rejoin later with a new invitation.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setConfirmLeave(true)}
              >
                Leave board
              </Button>
            </div>
          )}
        </div>
      )}
    </section>
  )
}

function InvitationList({ boardId }: { boardId: string }) {
  const invitations = useBoardInvitations(boardId)
  const revoke = useRevokeInvitation(boardId)
  const { showToast } = useToast()

  return (
    <section aria-labelledby="share-invitations-heading" className="space-y-3">
      <div className="flex items-center gap-2">
        <Mail size={16} aria-hidden="true" className="text-muted" />
        <h3 id="share-invitations-heading" className="text-sm font-semibold">
          Invitations
        </h3>
      </div>
      {invitations.isPending ? (
        <p role="status" className="text-sm text-muted">
          Loading invitations…
        </p>
      ) : invitations.isError ? (
        <p role="alert" className="text-sm text-danger">
          {errorMessage(invitations.error)}
        </p>
      ) : invitations.data.data.items.length === 0 ? (
        <p className="text-sm text-muted">No invitations have been created.</p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {invitations.data.data.items.map((invitation) => (
            <li
              key={invitation.id}
              className="flex flex-wrap items-center gap-2 px-3 py-2.5"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {invitation.email || 'Anyone with the link'}
                </p>
                <p className="text-xs text-muted">
                  {roleLabel(invitation.role)} · {statusLabel(invitation)} ·{' '}
                  {invitation.status === 'PENDING'
                    ? 'expires ' + relativeTime(invitation.expiresAt)
                    : 'created ' + fullDate(invitation.createdAt)}
                </p>
              </div>
              {invitation.status === 'PENDING' && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Revoke invitation"
                  disabled={revoke.isPending}
                  onClick={() =>
                    revoke.mutate(invitation.id, {
                      onSuccess: () => showToast('Invitation revoked'),
                      onError: (error) =>
                        showToast(errorMessage(error), 'error'),
                    })
                  }
                >
                  {revoke.isPending ? (
                    <Loader2
                      size={16}
                      aria-hidden="true"
                      className="animate-spin motion-reduce:animate-none"
                    />
                  ) : (
                    <Trash2 size={16} aria-hidden="true" />
                  )}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted">
        Revoked invitations are deleted after 5 days.
      </p>
    </section>
  )
}

export function ShareDialog({
  board,
  open,
  onClose,
}: {
  board: BoardSummary
  open: boolean
  onClose: () => void
}) {
  if (!open) return null
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Share board"
      description={
        board.isOwner
          ? 'Invite people, change their role, or revoke access to “' +
            board.title +
            '”.'
          : 'See who else can open “' + board.title + '”.'
      }
      className="max-w-xl"
    >
      <div className={cn('space-y-6', !board.isOwner && 'space-y-4')}>
        {board.isOwner && <GeneralAccess board={board} />}
        {board.isOwner && <InviteForm boardId={board.id} />}
        <MemberList board={board} />
        {board.isOwner && <InvitationList boardId={board.id} />}
      </div>
    </Dialog>
  )
}
