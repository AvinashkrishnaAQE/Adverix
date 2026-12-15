'use client';

import { Check, Copy, KeyRound, Lock, Power, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { toast } from 'sonner';

import { AppShell } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { Card, Empty, PageHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/form';
import { UsersSkeleton } from '@/components/ui/skeleton';
import { useCreateUser, useMe, useResetPassword, useUpdateUser, useUsers } from '@/hooks/useApi';
import { ApiError, errorMessage } from '@/lib/api';
import type { Role, WorkspaceUser } from '@/lib/types';
import { ago, cn } from '@/lib/utils';

const ROLES: { id: Role; label: string; can: string }[] = [
  { id: 'admin', label: 'Admin', can: 'Runs tests and manages people' },
  { id: 'tester', label: 'Tester', can: 'Sets up projects and runs tests' },
  { id: 'viewer', label: 'Viewer', can: 'Looks at results only' },
];
const ROLE_LABEL = Object.fromEntries(ROLES.map((r) => [r.id, r.label])) as Record<Role, string>;

function initials(name: string) {
  return name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

/** Shows a one-time password with a copy button. It is never shown again. */
function OneTimePassword({ email, password }: { email: string; password: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Could not copy. Select the password and copy it by hand.');
    }
  }
  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-line bg-raised/60 p-4">
        <div className="label-caps text-muted">One-time password for {email}</div>
        <div className="mt-2 flex items-center gap-2">
          <code className="flex-1 select-all break-all font-mono text-lg font-semibold tracking-wide">
            {password}
          </code>
          <Button variant="secondary" size="sm" onClick={copy}>
            {copied ? <Check className="h-4 w-4 text-ok" /> : <Copy className="h-4 w-4" />}
            {copied ? 'Copied' : 'Copy'}
          </Button>
        </div>
      </div>
      <ul className="space-y-1.5 text-sm text-muted">
        <li>• Send it to them in a private message, not a shared channel.</li>
        <li>• They must pick their own password the first time they sign in.</li>
        <li>
          • <span className="font-medium text-fg">This is the only time it is shown.</span> If it
          gets lost, reset the password again.
        </li>
      </ul>
    </div>
  );
}

function AddUser({ open, onClose }: { open: boolean; onClose: () => void }) {
  const create = useCreateUser();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('tester');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState<{ email: string; password: string } | null>(null);

  function close() {
    onClose();
    // Clear after the dialog has gone so the password doesn't flash away first.
    setTimeout(() => {
      setName('');
      setEmail('');
      setRole('tester');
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
      const r = await create.mutateAsync({ name: name.trim(), email: email.trim(), role });
      setDone({ email: r.user.email, password: r.temporaryPassword });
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
      title={done ? 'Account created' : 'Add a teammate'}
      description={
        done
          ? 'Share this one-time password with them so they can sign in.'
          : 'They can open every project. Their role decides what they can do there.'
      }
    >
      {done ? (
        <>
          <OneTimePassword email={done.email} password={done.password} />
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
            <legend className="mb-1.5 text-sm font-medium">Role</legend>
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
                  <span className="font-medium">{r.label}</span>
                  <span className="text-muted">{r.can}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" disabled={create.isPending}>
              <UserPlus className="h-4 w-4" />
              {create.isPending ? 'Creating…' : 'Create account'}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

type Pending = { kind: 'reset' | 'off'; user: WorkspaceUser } | null;

function Confirm({ pending, onClose }: { pending: Pending; onClose: () => void }) {
  const reset = useResetPassword();
  const update = useUpdateUser();
  const [password, setPassword] = useState<string | null>(null);
  const user = pending?.user;

  function close() {
    onClose();
    setTimeout(() => setPassword(null), 150);
  }

  async function go() {
    if (!pending || !user) return;
    try {
      if (pending.kind === 'reset') {
        const r = await reset.mutateAsync(user.id);
        setPassword(r.temporaryPassword);
      } else {
        await update.mutateAsync({ id: user.id, isActive: false });
        toast.success(`${user.name} can no longer sign in.`);
        close();
      }
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  const busy = reset.isPending || update.isPending;
  return (
    <Dialog
      open={Boolean(pending)}
      onClose={close}
      title={
        password
          ? 'New one-time password'
          : pending?.kind === 'reset'
            ? `Reset ${user?.name}'s password?`
            : `Turn off ${user?.name}'s account?`
      }
      description={
        password
          ? undefined
          : pending?.kind === 'reset'
            ? 'Their current password stops working and they are signed out everywhere. You get a one-time password to give them.'
            : 'They are signed out everywhere and can’t sign in again until you turn the account back on. Their past work stays.'
      }
    >
      {password && user ? (
        <>
          <OneTimePassword email={user.email} password={password} />
          <div className="mt-5 flex justify-end">
            <Button onClick={close}>Done</Button>
          </div>
        </>
      ) : (
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button
            variant={pending?.kind === 'off' ? 'danger' : 'primary'}
            onClick={go}
            disabled={busy}
          >
            {pending?.kind === 'reset' ? (
              <>
                <KeyRound className="h-4 w-4" /> {busy ? 'Resetting…' : 'Reset password'}
              </>
            ) : (
              <>
                <Power className="h-4 w-4" /> {busy ? 'Turning off…' : 'Turn off'}
              </>
            )}
          </Button>
        </div>
      )}
    </Dialog>
  );
}

function UserRow({
  u,
  isMe,
  onAsk,
}: {
  u: WorkspaceUser;
  isMe: boolean;
  onAsk: (p: NonNullable<Pending>) => void;
}) {
  const update = useUpdateUser();

  async function setRole(role: Role) {
    try {
      await update.mutateAsync({ id: u.id, role });
      toast.success(
        `${u.name} is now ${ROLE_LABEL[role] === 'Admin' ? 'an' : 'a'} ${ROLE_LABEL[role]}.`,
      );
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }
  async function turnOn() {
    try {
      await update.mutateAsync({ id: u.id, isActive: true });
      toast.success(`${u.name} can sign in again.`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  const status = !u.isActive
    ? { text: 'Turned off', cls: 'text-faint' }
    : u.mustChangePassword
      ? { text: 'Waiting for first sign-in', cls: 'text-med' }
      : { text: 'Active', cls: 'text-ok' };

  return (
    <li
      className={cn(
        'grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 px-4 py-3 sm:px-5 md:grid-cols-[auto_minmax(0,1fr)_140px_170px_220px]',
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
      <span className="col-start-2 md:col-start-auto">
        {isMe ? (
          <span
            className="inline-flex items-center gap-1.5 text-sm text-muted"
            title="Another admin can change your role"
          >
            {ROLE_LABEL[u.role]} <Lock className="h-3 w-3" />
          </span>
        ) : (
          <Select
            value={u.role}
            onChange={(e) => setRole(e.target.value as Role)}
            disabled={update.isPending || !u.isActive}
            aria-label={`Role for ${u.name}`}
            className="h-8 w-32"
          >
            {ROLES.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </Select>
        )}
      </span>
      <span className="col-start-2 text-xs md:col-start-auto">
        <span className={cn('font-medium', status.cls)}>{status.text}</span>
        <span className="block text-faint">
          {u.lastLoginAt ? `Last sign-in ${ago(u.lastLoginAt)}` : 'Never signed in'}
        </span>
      </span>
      <span className="col-start-2 flex gap-1 md:col-start-auto md:justify-end">
        {isMe ? (
          <Link
            href="/account"
            className="rounded-md px-2 py-1.5 text-xs font-medium text-accent hover:bg-accent/10"
          >
            My account
          </Link>
        ) : u.isActive ? (
          <>
            <Button variant="ghost" size="sm" onClick={() => onAsk({ kind: 'reset', user: u })}>
              Reset password
            </Button>
            <Button variant="ghost" size="sm" onClick={() => onAsk({ kind: 'off', user: u })}>
              Turn off
            </Button>
          </>
        ) : (
          <Button variant="ghost" size="sm" onClick={turnOn} disabled={update.isPending}>
            <Power className="h-3.5 w-3.5" /> Turn on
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

  // Home's "Add a teammate" link opens the dialog straight away.
  useEffect(() => {
    if (isAdmin && new URLSearchParams(window.location.search).get('add') === '1') {
      setAdding(true);
      window.history.replaceState(null, '', '/admin/users');
    }
  }, [isAdmin]);

  const active = (users ?? []).filter((u) => u.isActive);
  const off = (users ?? []).filter((u) => !u.isActive);

  return (
    <AppShell>
      {!me || (isAdmin && isLoading) ? (
        <UsersSkeleton />
      ) : !isAdmin ? (
        <Empty icon={<Lock className="h-6 w-6" />} title="Only admins can manage users">
          Ask an admin if you need someone added or a role changed.
        </Empty>
      ) : (
        <div className="space-y-6">
          <PageHeader
            eyebrow="Admin"
            title="Users & roles"
            description="Everyone here can open every project. Their role decides what they can do: Admins also manage people, Testers run tests, Viewers only look."
            actions={
              <Button onClick={() => setAdding(true)}>
                <UserPlus className="h-4 w-4" /> Add a teammate
              </Button>
            }
          />
          <Card>
            <div className="hidden grid-cols-[auto_minmax(0,1fr)_140px_170px_220px] gap-x-3 border-b border-line px-5 py-2 text-xs font-medium text-muted md:grid">
              <span className="w-9" />
              <span>Person</span>
              <span>Role</span>
              <span>Status</span>
              <span />
            </div>
            <ul className="divide-y divide-line">
              {[...active, ...off].map((u) => (
                <UserRow key={u.id} u={u} isMe={u.id === me.id} onAsk={setPending} />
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
          <Confirm pending={pending} onClose={() => setPending(null)} />
        </div>
      )}
    </AppShell>
  );
}
