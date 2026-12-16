'use client';

import { Eye, EyeOff, KeyRound, LaptopMinimal, ShieldCheck, Smartphone } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';

import { AppShell } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader, PageHeader } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/form';
import { AccountSkeleton, RowsSkeleton } from '@/components/ui/skeleton';
import {
  useChangePassword,
  useMe,
  useProjects,
  useRevokeOtherSessions,
  useRevokeSession,
  useSessions,
} from '@/hooks/useApi';
import { ApiError, errorMessage } from '@/lib/api';
import type { SignedInSession } from '@/lib/types';
import { ago, cn, dateTime } from '@/lib/utils';
import { WORKSPACE_ROLE_LABEL } from '@/lib/roles';
import { RoleTag } from '@/components/project/role-badge';

const MIN_LENGTH = 12;

function PasswordInput({
  id,
  value,
  onChange,
  autoComplete,
  invalid,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: string;
  invalid?: boolean;
}) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <Input
        id={id}
        type={shown ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        aria-invalid={invalid || undefined}
        className={cn('pr-10', invalid && 'border-crit')}
      />
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-faint hover:text-fg"
        aria-label={shown ? 'Hide password' : 'Show password'}
      >
        {shown ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

function ChangePassword({ required }: { required: boolean }) {
  const router = useRouter();
  const change = useChangePassword();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [tried, setTried] = useState(false);
  const [serverError, setServerError] = useState<{ field: string; message: string } | null>(null);

  const errors = {
    current: !current ? 'Enter your current password.' : null,
    next:
      next.length < MIN_LENGTH
        ? `Use at least ${MIN_LENGTH} characters (${next.length} so far).`
        : next === current
          ? 'Pick a password different from the current one.'
          : null,
    again: again !== next ? 'The two new passwords are not the same.' : null,
  };
  const shown = (k: keyof typeof errors) =>
    (tried && errors[k]) || (serverError?.field === k ? serverError.message : null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    setServerError(null);
    if (errors.current || errors.next || errors.again) return;
    try {
      const r = await change.mutateAsync({ currentPassword: current, newPassword: next });
      toast.success(
        r.signedOut
          ? `Password changed. ${r.signedOut} other device${r.signedOut === 1 ? ' was' : 's were'} signed out.`
          : 'Password changed.',
      );
      setCurrent('');
      setNext('');
      setAgain('');
      setTried(false);
      if (required) router.replace('/home');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'WRONG_PASSWORD')
        setServerError({ field: 'current', message: 'That is not your current password.' });
      else if (err instanceof ApiError && err.fieldErrors().newPassword)
        setServerError({ field: 'next', message: err.fieldErrors().newPassword });
      else toast.error(errorMessage(err));
    }
  }

  return (
    <Card id="password" className={cn('scroll-mt-20', required && 'border-accent')}>
      <CardHeader
        title="Change password"
        description={
          required
            ? 'Your account was given a one-time password. Pick your own to carry on.'
            : 'Other devices are signed out when you change it.'
        }
      />
      <CardBody>
        <form onSubmit={submit} noValidate className="max-w-md space-y-4">
          <Field
            label={required ? 'One-time password' : 'Current password'}
            htmlFor="pw-current"
            error={shown('current') ?? undefined}
          >
            <PasswordInput
              id="pw-current"
              value={current}
              onChange={setCurrent}
              autoComplete="current-password"
              invalid={Boolean(shown('current'))}
            />
          </Field>
          <Field
            label="New password"
            htmlFor="pw-new"
            hint={`At least ${MIN_LENGTH} characters. A few unrelated words make a strong one.`}
            error={shown('next') ?? undefined}
          >
            <PasswordInput
              id="pw-new"
              value={next}
              onChange={setNext}
              autoComplete="new-password"
              invalid={Boolean(shown('next'))}
            />
          </Field>
          <Field label="New password again" htmlFor="pw-again" error={shown('again') ?? undefined}>
            <PasswordInput
              id="pw-again"
              value={again}
              onChange={setAgain}
              autoComplete="new-password"
              invalid={Boolean(shown('again'))}
            />
          </Field>
          <Button type="submit" disabled={change.isPending}>
            <KeyRound className="h-4 w-4" />
            {change.isPending ? 'Saving…' : 'Change password'}
          </Button>
        </form>
      </CardBody>
    </Card>
  );
}

/** "Chrome on Linux" from a user-agent string; good enough to tell devices apart. */
function deviceName(ua: string | null) {
  if (!ua) return { label: 'Unknown device', phone: false };
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /OPR\//.test(ua)
      ? 'Opera'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Chrome\//.test(ua)
          ? 'Chrome'
          : /Safari\//.test(ua)
            ? 'Safari'
            : /curl|node|python|axios|undici/i.test(ua)
              ? 'Script'
              : 'Browser';
  const os = /iPhone|iPad/.test(ua)
    ? 'iOS'
    : /Android/.test(ua)
      ? 'Android'
      : /Windows/.test(ua)
        ? 'Windows'
        : /Mac OS X/.test(ua)
          ? 'macOS'
          : /Linux/.test(ua)
            ? 'Linux'
            : null;
  return {
    label: os ? `${browser} on ${os}` : browser,
    phone: /iPhone|Android|Mobile/.test(ua),
  };
}

function Devices() {
  const { data: sessions, isLoading } = useSessions();
  const revoke = useRevokeSession();
  const revokeOthers = useRevokeOtherSessions();
  const others = (sessions ?? []).filter((s) => !s.current);

  async function signOut(s: SignedInSession) {
    try {
      await revoke.mutateAsync(s.id);
      toast.success(`${deviceName(s.userAgent).label} was signed out.`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }
  async function signOutOthers() {
    try {
      const r = await revokeOthers.mutateAsync();
      toast.success(
        `${r.signedOut} other device${r.signedOut === 1 ? ' was' : 's were'} signed out.`,
      );
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <Card id="devices" className="scroll-mt-20">
      <CardHeader
        title="Signed-in devices"
        description="Each browser where you are signed in. Sign out any you don't recognise."
        action={
          others.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={signOutOthers}
              disabled={revokeOthers.isPending}
            >
              Sign out everywhere else
            </Button>
          )
        }
      />
      {isLoading ? (
        <RowsSkeleton rows={2} />
      ) : (
        <ul className="divide-y divide-line">
          {(sessions ?? []).map((s) => {
            const d = deviceName(s.userAgent);
            const Icon = d.phone ? Smartphone : LaptopMinimal;
            return (
              <li key={s.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                <Icon className="h-5 w-5 shrink-0 text-muted" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-sm font-medium">
                    {d.label}
                    {s.current && (
                      <span className="rounded bg-ok/15 px-1.5 py-0.5 text-[11px] font-semibold text-ok">
                        This device
                      </span>
                    )}
                  </span>
                  <span
                    className="block truncate text-xs text-faint"
                    title={`Signed in ${dateTime(s.createdAt)}`}
                  >
                    {s.current ? 'Active now' : `Last active ${ago(s.lastSeenAt)}`}
                    {s.ip && ` · ${s.ip.replace(/^::ffff:/, '')}`} · signed in {ago(s.createdAt)}
                  </span>
                </span>
                {!s.current && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => signOut(s)}
                    disabled={revoke.isPending && revoke.variables === s.id}
                  >
                    Sign out
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

/** Every project this person is on, with their role there. */
function YourProjects({ isAdmin }: { isAdmin: boolean }) {
  const { data: projects } = useProjects();
  const list = (projects ?? []).filter((p) => !p.archivedAt);
  return (
    <div className="border-t border-line">
      <div className="px-4 pb-1 pt-3 text-xs font-medium text-muted sm:px-5">
        Your projects and role there
      </div>
      {isAdmin && (
        <p className="px-4 pb-2 text-xs text-faint sm:px-5">
          As a workspace admin you can manage every project.
        </p>
      )}
      {list.length ? (
        <ul className="pb-2">
          {list.map((p) => (
            <li key={p.id}>
              <Link
                href={`/p/${p.id}/people`}
                className="flex items-center gap-2 px-4 py-1.5 text-sm hover:bg-raised/50 sm:px-5"
              >
                <span className="min-w-0 flex-1 truncate">{p.name}</span>
                {p.role && <RoleTag role={p.role} />}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 pb-3 text-xs text-faint sm:px-5">
          None yet. A Project admin can add you.
        </p>
      )}
    </div>
  );
}

export default function AccountPage() {
  const { data: me } = useMe();
  const required = Boolean(me?.mustChangePassword);
  return (
    <AppShell>
      {!me ? (
        <AccountSkeleton />
      ) : (
        <div className="space-y-6">
          <PageHeader
            eyebrow="Account"
            title="My account"
            description="Your sign-in details and the devices you are signed in on."
          />
          {required && (
            <div className="flex items-start gap-3 rounded-lg border border-accent/40 bg-accent/[0.07] px-4 py-3 text-sm">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
              <p>
                <span className="font-semibold">Set your own password first.</span>{' '}
                <span className="text-muted">
                  The rest of Adverix opens once you have changed the one-time password you were
                  given.
                </span>
              </p>
            </div>
          )}
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="min-w-0 space-y-6">
              <ChangePassword required={required} />
              {!required && <Devices />}
            </div>
            <Card className="h-fit">
              <CardHeader title="Profile" />
              <dl className="divide-y divide-line text-sm">
                {[
                  ['Name', me.name],
                  ['Email', me.email],
                  ['Role', WORKSPACE_ROLE_LABEL[me.role]],
                ].map(([k, v]) => (
                  <div key={k} className="flex gap-3 px-4 py-2.5 sm:px-5">
                    <dt className="w-14 shrink-0 text-muted">{k}</dt>
                    <dd className="min-w-0 truncate font-medium">{v}</dd>
                  </div>
                ))}
              </dl>
              <p className="border-t border-line px-4 py-3 text-xs text-faint sm:px-5">
                A workspace admin can change your name or workspace role.
              </p>
              <YourProjects isAdmin={me.role === 'admin'} />
            </Card>
          </div>
        </div>
      )}
    </AppShell>
  );
}
