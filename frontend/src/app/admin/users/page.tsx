'use client';

import { Ban, CircleCheck, Lock, Send, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { toast } from 'sonner';

import { AppShell } from '@/components/layout/app-shell';
import { InviteOutcome, initials } from '@/components/people/invite-outcome';
import { RoleTag } from '@/components/project/role-badge';
import { Button } from '@/components/ui/button';
import { Card, Empty, PageHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/form';
import { UsersSkeleton } from '@/components/ui/skeleton';
import {
  useCreateUser,
  useMe,
  useProjects,
  useResendInvite,
  useUpdateUser,
  useUsers,
} from '@/hooks/useApi';
import { ApiError, errorMessage } from '@/lib/api';
import { PROJECT_ROLE_LABEL, WORKSPACE_ROLE_LABEL, withArticle } from '@/lib/roles';
import type { InviteResult, ProjectRole, Role, WorkspaceUser } from '@/lib/types';
import { ago, cn } from '@/lib/utils';

const ROLES: { id: Role; can: string }[] = [
  { id: 'member', can: 'Sees only the projects they’re added to' },
  { id: 'admin', can: 'Sees and manages every project, adds people' },
];
const PROJECT_ROLES: ProjectRole[] = ['admin', 'tester', 'viewer'];

/** Optional: put a new person on projects straight away, with a role in each. */
function ProjectPicker({
  value,
  onChange,
}: {
  value: Record<string, ProjectRole>;
  onChange: (v: Record<string, ProjectRole>) => void;
}) {
  const { data: projects } = useProjects();
  const list = (projects ?? []).filter((p) => !p.archivedAt);
  if (!list.length) return null;
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-medium">
        Add to projects <span className="font-normal text-muted">(optional)</span>
      </legend>
      <p className="mb-2 text-xs text-muted">
        You can also do this later from each project&apos;s People page.
      </p>
      <ul className="max-h-48 space-y-1.5 overflow-y-auto">
        {list.map((p) => {
          const on = p.id in value;
          return (
            <li
              key={p.id}
              className={cn(
                'flex items-center gap-3 rounded-md border px-3 py-1.5 text-sm transition-colors',
                on ? 'border-accent bg-accent/[0.07]' : 'border-line',
              )}
            >
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 py-1">
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => {
                    const next = { ...value };
                    if (on) delete next[p.id];
                    else next[p.id] = 'tester';
                    onChange(next);
                  }}
                />
                <span className="truncate">{p.name}</span>
              </label>
              {on && (
                <Select
                  value={value[p.id]}
                  onChange={(e) => onChange({ ...value, [p.id]: e.target.value as ProjectRole })}
                  aria-label={`Role on ${p.name}`}
                  className="h-8 w-36"
                >
                  {PROJECT_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {PROJECT_ROLE_LABEL[r]}
                    </option>
                  ))}
                </Select>
              )}
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}

/** Up to three project chips, then "+N more". */
function ProjectChips({ projects }: { projects: WorkspaceUser['projects'] }) {
  if (!projects.length) return <span className="text-xs text-faint">No projects yet</span>;
  const shown = projects.slice(0, 3);
  return (
    <span className="flex flex-wrap gap-1.5">
      {shown.map((p) => (
        <Link
          key={p.id}
          href={`/p/${p.id}/people`}
          className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-line px-1.5 py-0.5 text-xs hover:border-faint"
          title={`${PROJECT_ROLE_LABEL[p.role]} on ${p.name}`}
        >
          <span className="max-w-[9rem] truncate">{p.name}</span>
          <RoleTag role={p.role} className="px-1.5 py-0 text-[10px]" />
        </Link>
      ))}
      {projects.length > shown.length && (
        <span className="self-center text-xs text-muted">
          +{projects.length - shown.length} more
        </span>
      )}
    </span>
  );
}

function AddUser({ open, onClose }: { open: boolean; onClose: () => void }) {
  const create = useCreateUser();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('member');
  const [projects, setProjects] = useState<Record<string, ProjectRole>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState<{ email: string; invite: InviteResult } | null>(null);

  function close() {
    onClose();
    // Clear after the dialog has gone so the result doesn't flash away first.
    setTimeout(() => {
      setName('');
      setEmail('');
      setRole('member');
      setProjects({});
      setErrors({});
      setDone(null);
    }, 150);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const found: Record<string, string> = {};
    if (name.trim().length < 2) found.name = 'Enter their name.';
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) found.email = 'Enter a valid email address.';
    setErrors(found);
    if (Object.keys(found).length) return;
    try {
      const r = await create.mutateAsync({
        name: name.trim(),
        email: email.trim(),
        role,
        projects: Object.entries(projects).map(([projectId, r]) => ({ projectId, role: r })),
      });
      setDone({ email: r.user.email, invite: r.invite });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409)
        setErrors({ email: 'Someone with this email already has an account.' });
      else if (err instanceof ApiError && Object.keys(err.fieldErrors()).length)
        setErrors(err.fieldErrors());
      else toast.error(errorMessage(err));
    }
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      title={done ? (done.invite.emailed ? 'Invite sent' : 'Account created') : 'Add a teammate'}
      description={
        done
          ? undefined
          : "We'll email them a link to choose their password. What they can do inside a project depends on their role there."
      }
    >
      {done ? (
        <>
          <InviteOutcome email={done.email} invite={done.invite} />
          <div className="mt-5 flex justify-end">
            <Button onClick={close}>Done</Button>
          </div>
        </>
      ) : (
        <form onSubmit={submit} noValidate className="space-y-4">
          <Field label="Name" htmlFor="u-name" error={errors.name}>
            <Input
              id="u-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="off"
              autoFocus
            />
          </Field>
          <Field label="Work email" htmlFor="u-email" error={errors.email}>
            <Input
              id="u-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="off"
            />
          </Field>
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">Workspace role</legend>
            <div className="space-y-1.5">
              {ROLES.map((r) => (
                <label
                  key={r.id}
                  className={cn(
                    'flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm transition-colors',
                    role === r.id
                      ? 'border-accent bg-accent/[0.07]'
                      : 'border-line hover:border-faint',
                  )}
                >
                  <input
                    type="radio"
                    name="role"
                    value={r.id}
                    checked={role === r.id}
                    onChange={() => setRole(r.id)}
                  />
                  <span className="font-medium">{WORKSPACE_ROLE_LABEL[r.id]}</span>
                  <span className="text-muted">{r.can}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {role === 'member' && <ProjectPicker value={projects} onChange={setProjects} />}
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" disabled={create.isPending}>
              <Send className="h-4 w-4" />
              {create.isPending ? 'Sending invite…' : 'Send invite'}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

type Pending = WorkspaceUser | null;

function ConfirmBlock({ user, onClose }: { user: Pending; onClose: () => void }) {
  const update = useUpdateUser();

  async function go() {
    if (!user) return;
    try {
      await update.mutateAsync({ id: user.id, isActive: false });
      toast.success(`${user.name} can no longer sign in.`);
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <Dialog
      open={Boolean(user)}
      onClose={onClose}
      title={`Block ${user?.name ?? ''}'s access?`}
      description="They are signed out everywhere and can’t sign in until you allow access again. Their past work stays."
    >
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="danger" onClick={go} disabled={update.isPending}>
          <Ban className="h-4 w-4" /> {update.isPending ? 'Blocking…' : 'Block access'}
        </Button>
      </div>
    </Dialog>
  );
}

function UserRow({
  u,
  isMe,
  onAsk,
  onLink,
}: {
  u: WorkspaceUser;
  isMe: boolean;
  onAsk: (u: WorkspaceUser) => void;
  onLink: (v: { email: string; invite: InviteResult }) => void;
}) {
  const update = useUpdateUser();
  const resend = useResendInvite();

  async function resendInvite() {
    try {
      const { invite } = await resend.mutateAsync(u.id);
      if (invite.emailed)
        toast.success(`New invite sent to ${u.email}. The old link no longer works.`);
      else onLink({ email: u.email, invite });
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function setRole(role: Role) {
    try {
      await update.mutateAsync({ id: u.id, role });
      toast.success(`${u.name} is now ${withArticle(WORKSPACE_ROLE_LABEL[role])}.`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }
  async function allow() {
    try {
      await update.mutateAsync({ id: u.id, isActive: true });
      toast.success(`${u.name} can sign in again.`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  const status = !u.isActive
    ? { text: 'Access blocked', cls: 'text-faint' }
    : u.invitePending
      ? { text: 'Invited', cls: 'text-med' }
      : u.mustChangePassword
        ? { text: 'Waiting for first sign-in', cls: 'text-med' }
        : { text: 'Active', cls: 'text-ok' };

  return (
    <li
      className={cn(
        'grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 px-4 py-3 sm:px-5 xl:grid-cols-[auto_minmax(0,1fr)_170px_minmax(0,1.3fr)_140px_210px]',
        !u.isActive && 'opacity-60',
      )}
    >
      <span className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-raised text-xs font-semibold">
        {initials(u.name)}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium">
          {u.name}
          {isMe && <span className="font-normal text-muted"> (you)</span>}
        </span>
        <span className="block truncate text-xs text-faint">{u.email}</span>
      </span>
      <span className="col-start-2 xl:col-start-auto">
        {isMe ? (
          <span
            className="inline-flex items-center gap-1.5 text-sm text-muted"
            title="Another workspace admin can change your role"
          >
            {WORKSPACE_ROLE_LABEL[u.role]} <Lock className="h-3 w-3" />
          </span>
        ) : (
          <Select
            value={u.role}
            onChange={(e) => setRole(e.target.value as Role)}
            disabled={update.isPending || !u.isActive}
            aria-label={`Workspace role for ${u.name}`}
            className="h-8 w-40"
          >
            {ROLES.map((r) => (
              <option key={r.id} value={r.id}>
                {WORKSPACE_ROLE_LABEL[r.id]}
              </option>
            ))}
          </Select>
        )}
      </span>
      <span className="col-start-2 min-w-0 xl:col-start-auto">
        {u.role === 'admin' ? (
          <span className="text-xs text-muted">Every project, as Project admin</span>
        ) : (
          <ProjectChips projects={u.projects} />
        )}
      </span>
      <span className="col-start-2 text-xs md:col-start-auto">
        <span className={cn('font-medium', status.cls)}>{status.text}</span>
        <span className="block text-faint">
          {u.invitePending && u.isActive
            ? 'Not signed in yet'
            : u.lastLoginAt
              ? `Last sign-in ${ago(u.lastLoginAt)}`
              : 'Never signed in'}
        </span>
      </span>
      <span className="col-start-2 flex gap-1 md:col-start-auto xl:justify-end">
        {isMe ? (
          <Link
            href="/account"
            className="rounded-md px-2 py-1.5 text-xs font-medium text-accent hover:bg-accent/10"
          >
            My account
          </Link>
        ) : u.isActive ? (
          <>
            {u.invitePending && (
              <Button variant="ghost" size="sm" onClick={resendInvite} disabled={resend.isPending}>
                <Send className="h-3.5 w-3.5" /> {resend.isPending ? 'Sending…' : 'Resend invite'}
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={() => onAsk(u)}>
              <Ban className="h-3.5 w-3.5" /> Block access
            </Button>
          </>
        ) : (
          <Button variant="ghost" size="sm" onClick={allow} disabled={update.isPending}>
            <CircleCheck className="h-3.5 w-3.5" /> Allow access
          </Button>
        )}
      </span>
    </li>
  );
}

export default function UsersPage() {
  const { data: me } = useMe();
  const isAdmin = me?.role === 'admin';
  const { data: users, isLoading } = useUsers(isAdmin);
  const [adding, setAdding] = useState(false);
  const [pending, setPending] = useState<Pending>(null);
  const [linkFor, setLinkFor] = useState<{ email: string; invite: InviteResult } | null>(null);

  // Home's "Add a teammate" link opens the dialog straight away.
  useEffect(() => {
    if (isAdmin && new URLSearchParams(window.location.search).get('add') === '1') {
      setAdding(true);
      window.history.replaceState(null, '', '/admin/users');
    }
  }, [isAdmin]);

  const active = (users ?? []).filter((u) => u.isActive);
  const blocked = (users ?? []).filter((u) => !u.isActive);

  return (
    <AppShell>
      {!me || (isAdmin && isLoading) ? (
        <UsersSkeleton />
      ) : !isAdmin ? (
        <Empty icon={<Lock className="h-6 w-6" />} title="Only workspace admins can see everyone">
          To add someone to a project or change their role there, open the project&apos;s People
          page. Its Project admins can do it.
        </Empty>
      ) : (
        <div className="space-y-6">
          <PageHeader
            eyebrow="Workspace"
            title="People"
            description="Everyone in Adverix. Workspace admins see every project; Members see only the projects they're on, with a role in each: Project admin, Tester or Viewer."
            actions={
              <Button onClick={() => setAdding(true)}>
                <UserPlus className="h-4 w-4" /> Add a teammate
              </Button>
            }
          />
          <Card>
            <div className="hidden grid-cols-[auto_minmax(0,1fr)_170px_minmax(0,1.3fr)_140px_210px] gap-x-3 border-b border-line px-5 py-2 text-xs font-medium text-muted xl:grid">
              <span className="w-9" />
              <span>Person</span>
              <span>Workspace role</span>
              <span>Projects and role there</span>
              <span>Status</span>
              <span />
            </div>
            <ul className="divide-y divide-line">
              {[...active, ...blocked].map((u) => (
                <UserRow
                  key={u.id}
                  u={u}
                  isMe={u.id === me.id}
                  onAsk={setPending}
                  onLink={setLinkFor}
                />
              ))}
            </ul>
          </Card>
          {active.length === 1 && (
            <p className="text-sm text-muted">
              You are the only one here so far.{' '}
              <button
                type="button"
                onClick={() => setAdding(true)}
                className="font-medium text-accent hover:underline"
              >
                Add a teammate
              </button>{' '}
              to share the work.
            </p>
          )}
          <AddUser open={adding} onClose={() => setAdding(false)} />
          <ConfirmBlock user={pending} onClose={() => setPending(null)} />
          <Dialog open={Boolean(linkFor)} onClose={() => setLinkFor(null)} title="New invite link">
            {linkFor && <InviteOutcome email={linkFor.email} invite={linkFor.invite} />}
            <div className="mt-5 flex justify-end">
              <Button onClick={() => setLinkFor(null)}>Done</Button>
            </div>
          </Dialog>
        </div>
      )}
    </AppShell>
  );
}
