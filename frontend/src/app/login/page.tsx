'use client';

import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Eye, EyeOff, Lock, Mail } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState, type FormEvent } from 'react';

import { api, errorMessage } from '@/lib/api';

import { AuthShell, FieldInput, MagneticButton, prefersReduced } from './auth-ui';
import { ENGAGE_EVENT, GRANTED_EVENT, LOCK_MS, RESET_EVENT } from './login-stage';

function LoginForm() {
  const router = useRouter();
  const qc = useQueryClient();
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  // "Forgot password?" only shows once email is set up on the server.
  const [canReset, setCanReset] = useState(false);
  useEffect(() => {
    api
      .get<{ enabled: boolean }>('/auth/reset/available')
      .then((r) => setCanReset(r.enabled))
      .catch(() => setCanReset(false));
  }, []);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [granted, setGranted] = useState(false);

  /** Plays the target-lock sequence, then moves on. Any click or Esc skips it; reduced motion skips it entirely. */
  function enter(dest: string) {
    const go = () => {
      router.replace(dest);
      router.refresh();
    };
    if (prefersReduced()) return go();
    router.prefetch(dest);
    setGranted(true);
    const r = document.querySelector('.ax-btn')?.getBoundingClientRect();
    window.dispatchEvent(
      new CustomEvent(GRANTED_EVENT, {
        detail: {
          x: r ? r.left + r.width / 2 : innerWidth / 2,
          y: r ? r.top + r.height / 2 : innerHeight / 2,
        },
      }),
    );
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      window.removeEventListener('pointerdown', finish);
      window.removeEventListener('keydown', onKey);
      go();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && finish();
    const timer = setTimeout(finish, LOCK_MS);
    window.addEventListener('pointerdown', finish);
    window.addEventListener('keydown', onKey);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    if (!prefersReduced()) window.dispatchEvent(new Event(ENGAGE_EVENT));
    try {
      const r = await api.post<{ user: { mustChangePassword?: boolean } }>('/auth/login', {
        email,
        password,
      });
      // Start clean: nothing cached for whoever used this browser before may show for this person.
      qc.clear();
      const next = params.get('next');
      // A one-time password must be replaced before anything else.
      if (r.user?.mustChangePassword) enter('/account');
      // Only same-site paths, never an absolute URL from the query string.
      else enter(next && next.startsWith('/') && !next.startsWith('//') ? next : '/home');
    } catch (err) {
      window.dispatchEvent(new Event(RESET_EVENT));
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-7 space-y-4">
      <FieldInput
        id="email"
        label="Email"
        icon={Mail}
        type="email"
        autoComplete="username"
        required
        autoFocus
        placeholder="you@company.com"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <FieldInput
        id="password"
        label="Password"
        icon={Lock}
        type={show ? 'text' : 'password'}
        autoComplete="current-password"
        required
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        labelEnd={
          canReset && (
            <Link
              href={
                email ? `/forgot-password?email=${encodeURIComponent(email)}` : '/forgot-password'
              }
              className="text-sm font-medium text-accent hover:underline"
            >
              Forgot password?
            </Link>
          )
        }
        end={
          <button
            type="button"
            onClick={() => setShow((v) => !v)}
            className="ax-eye"
            aria-label={show ? 'Hide password' : 'Show password'}
            aria-pressed={show}
          >
            {show ? (
              <EyeOff className="h-4 w-4" strokeWidth={1.7} />
            ) : (
              <Eye className="h-4 w-4" strokeWidth={1.7} />
            )}
          </button>
        }
      />
      {error && (
        <p
          role="alert"
          className="rounded-lg border border-crit/40 bg-crit/10 px-3 py-2 text-sm text-crit"
        >
          {error}
        </p>
      )}
      <div className="pt-2">
        <MagneticButton busy={busy} granted={granted}>
          Sign in <ArrowRight className="h-4 w-4" strokeWidth={2} />
        </MagneticButton>
      </div>
    </form>
  );
}

export default function LoginPage() {
  return (
    <AuthShell>
      <h1 className="text-[30px] font-semibold leading-[1.12] tracking-[-0.02em]">
        Attack your chatbot <span className="ax-accent-text">before someone else does.</span>
      </h1>
      <p className="mt-3 text-[15px] leading-relaxed text-muted">
        Prompt-injection and data-extraction campaigns against your chatbot&apos;s REST API, judged
        and filed as findings. Sign in with the account your administrator created.
      </p>
      <Suspense>
        <LoginForm />
      </Suspense>
      <p className="mt-6 border-t border-line pt-4 text-center text-xs text-faint">
        Only test systems you have written permission to test.
      </p>
    </AuthShell>
  );
}
