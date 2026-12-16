'use client';

import { ArrowLeft, ArrowRight, CircleAlert, CircleCheck, Eye, EyeOff, Lock } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState, type FormEvent } from 'react';

import { Bone } from '@/components/ui/skeleton';
import { api, ApiError, errorMessage } from '@/lib/api';

import { AuthShell, FieldInput, MagneticButton } from './auth-ui';

const MIN_LENGTH = 12;

type State = 'checking' | 'ready' | 'invalid' | 'done';
export type LinkMode = 'reset' | 'invite';

/** Everything that differs between a forgot-password link and a new user's invite link. */
const COPY = {
  reset: {
    path: '/reset-password',
    title: 'Choose a new password',
    intro: "After this you'll be signed out on every device, then sign in with the new password.",
    invalid:
      'This link has expired or was already used. Links work once, for 30 minutes, and asking for a new one cancels the older ones.',
    field: 'New password',
    again: 'New password again',
    save: 'Save new password',
    done: "Your password is changed, and you've been signed out on every device. Sign in with the new password.",
  },
  invite: {
    path: '/set-password',
    title: 'Welcome to Adverix',
    intro: "Choose a password for your account. You'll sign in with your email and this password.",
    invalid:
      'This invite has expired or was already used. Invites work once, for 7 days, and a newer invite cancels older ones. Ask the admin who invited you to send a new one.',
    field: 'Password',
    again: 'Password again',
    save: 'Set my password',
    done: "You're all set. Sign in with your email and the password you just chose.",
  },
} as const;

function PasswordForm({ mode }: { mode: LinkMode }) {
  const copy = COPY[mode];
  const params = useSearchParams();
  // Read once, then dropped from the address bar so it isn't kept in history or sent onwards.
  const [token] = useState(() => params.get('token') ?? '');
  const [state, setState] = useState<State>('checking');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [show, setShow] = useState(false);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    window.history.replaceState(null, '', copy.path);
    if (!token) {
      setState('invalid');
      return;
    }
    api
      .post<{ valid: boolean }>('/auth/reset/check', { token })
      .then((r) => setState(r.valid ? 'ready' : 'invalid'))
      .catch(() => setState('invalid'));
  }, [token, copy.path]);

  const problem =
    next.length < MIN_LENGTH
      ? `Use at least ${MIN_LENGTH} characters (${next.length} so far).`
      : again !== next
        ? 'The two passwords are not the same.'
        : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    setError('');
    if (problem) return;
    setBusy(true);
    try {
      await api.post('/auth/reset', { token, newPassword: next });
      setState('done');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'RESET_LINK_INVALID') setState('invalid');
      else setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (state === 'checking')
    return (
      <div className="mt-7 space-y-4" role="status" aria-busy="true">
        <span className="sr-only">Checking your link…</span>
        <Bone className="h-3 w-28" />
        <Bone className="h-11 w-full rounded-lg" />
        <Bone className="h-3 w-36" />
        <Bone className="h-11 w-full rounded-lg" />
      </div>
    );

  if (state === 'invalid')
    return (
      <div className="mt-6 space-y-4">
        <div className="flex items-start gap-3 rounded-lg border border-med/40 bg-med/10 px-4 py-3">
          <CircleAlert className="mt-0.5 h-5 w-5 shrink-0 text-med" />
          <p className="text-sm leading-relaxed">{copy.invalid}</p>
        </div>
        {mode === 'reset' && (
          <p>
            <Link href="/forgot-password" className="font-medium text-accent hover:underline">
              Ask for a new link
            </Link>
          </p>
        )}
      </div>
    );

  if (state === 'done')
    return (
      <div className="mt-6 space-y-5" role="status">
        <div className="flex items-start gap-3 rounded-lg border border-ok/40 bg-ok/10 px-4 py-3">
          <CircleCheck className="mt-0.5 h-5 w-5 shrink-0 text-ok" />
          <p className="text-sm leading-relaxed">{copy.done}</p>
        </div>
        <p>
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 font-medium text-accent hover:underline"
          >
            Go to sign in <ArrowRight className="h-4 w-4" />
          </Link>
        </p>
      </div>
    );

  const eye = (
    <button
      type="button"
      onClick={() => setShow((v) => !v)}
      className="ax-eye"
      aria-label={show ? 'Hide passwords' : 'Show passwords'}
      aria-pressed={show}
    >
      {show ? (
        <EyeOff className="h-4 w-4" strokeWidth={1.7} />
      ) : (
        <Eye className="h-4 w-4" strokeWidth={1.7} />
      )}
    </button>
  );

  return (
    <form onSubmit={submit} noValidate className="mt-7 space-y-4">
      <div>
        <FieldInput
          id="new-password"
          label={copy.field}
          icon={Lock}
          type={show ? 'text' : 'password'}
          autoComplete="new-password"
          autoFocus
          value={next}
          onChange={(e) => setNext(e.target.value)}
          aria-describedby="new-password-hint"
          end={eye}
        />
        <p id="new-password-hint" className="mt-1.5 text-xs text-muted">
          At least {MIN_LENGTH} characters. A few unrelated words make a strong one.
        </p>
      </div>
      <FieldInput
        id="again"
        label={copy.again}
        icon={Lock}
        type={show ? 'text' : 'password'}
        autoComplete="new-password"
        value={again}
        onChange={(e) => setAgain(e.target.value)}
      />
      {((tried && problem) || error) && (
        <p
          role="alert"
          className="rounded-lg border border-crit/40 bg-crit/10 px-3 py-2 text-sm text-crit"
        >
          {error || problem}
        </p>
      )}
      <div className="pt-2">
        <MagneticButton busy={busy} busyLabel="Saving…">
          {copy.save} <ArrowRight className="h-4 w-4" strokeWidth={2} />
        </MagneticButton>
      </div>
    </form>
  );
}

/** The page an emailed link opens: a forgot-password reset, or a new user's invite. */
export function PasswordLinkPage({ mode }: { mode: LinkMode }) {
  const copy = COPY[mode];
  return (
    <AuthShell>
      <h1 className="text-[28px] font-semibold leading-[1.15] tracking-[-0.02em]">{copy.title}</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-muted">{copy.intro}</p>
      <Suspense>
        <PasswordForm mode={mode} />
      </Suspense>
      <p className="mt-6 border-t border-line pt-4 text-center text-sm">
        <Link
          href="/login"
          className="inline-flex items-center gap-1.5 font-medium text-accent hover:underline"
        >
          <ArrowLeft className="h-4 w-4" /> Back to sign in
        </Link>
      </p>
    </AuthShell>
  );
}
