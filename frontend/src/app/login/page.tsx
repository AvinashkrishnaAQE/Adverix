'use client';

import { ArrowRight, Check, Eye, EyeOff, Lock, Mail, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Suspense,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';

import { Logo } from '@/components/layout/logo';
import { ThemeToggle } from '@/components/layout/topbar';
import { api, errorMessage } from '@/lib/api';

import { ENGAGE_EVENT, GRANTED_EVENT, LOCK_MS, LoginStage, RESET_EVENT } from './login-stage';
import './login.css';

const prefersReduced = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Tracks the pointer over a still wrapper and writes local coordinates (and a -1..1 offset) as CSS variables. */
function usePointerVars() {
  const ref = useRef<HTMLDivElement>(null);
  const onPointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const el = ref.current;
    if (!el || e.pointerType !== 'mouse' || prefersReduced()) return;
    const r = el.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    el.style.setProperty('--cx', `${x}px`);
    el.style.setProperty('--cy', `${y}px`);
    el.style.setProperty('--tx', ((x / r.width - 0.5) * 2).toFixed(3));
    el.style.setProperty('--ty', ((y / r.height - 0.5) * 2).toFixed(3));
    el.dataset.lit = 'on';
  };
  const onPointerLeave = () => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty('--tx', '0');
    el.style.setProperty('--ty', '0');
    el.dataset.lit = 'off';
  };
  return { ref, onPointerMove, onPointerLeave };
}

function FieldInput({
  id,
  label,
  icon: Icon,
  end,
  ...input
}: {
  id: string;
  label: string;
  icon: LucideIcon;
  end?: ReactNode;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      <div className="ax-input-wrap">
        <Icon className="ax-input-icon" strokeWidth={1.7} aria-hidden />
        <input
          id={id}
          className="ax-input"
          style={end ? { paddingRight: '3rem' } : undefined}
          {...input}
        />
        {end}
      </div>
    </div>
  );
}

/** Primary button: the face is pulled toward the cursor (the button's own hit area stays put) and its label flips. */
function MagneticButton({
  busy,
  granted,
  children,
}: {
  busy: boolean;
  granted: boolean;
  children: ReactNode;
}) {
  const label = granted ? (
    <>
      Access granted <Check className="h-4 w-4" strokeWidth={2.2} />
    </>
  ) : busy ? (
    'Signing in…'
  ) : (
    children
  );
  const { ref, onPointerMove, onPointerLeave } = usePointerVars();
  return (
    <div
      ref={ref}
      className="ax-magnet"
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      data-lit="off"
    >
      <button type="submit" disabled={busy} className="ax-btn">
        <span className="ax-btn-face">
          <span className="ax-flip">
            <span className="ax-flip-face">{label}</span>
            <span aria-hidden className="ax-flip-face ax-flip-back">
              {label}
            </span>
          </span>
        </span>
      </button>
    </div>
  );
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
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

function Card({ children }: { children: ReactNode }) {
  const { ref, onPointerMove, onPointerLeave } = usePointerVars();
  return (
    <div
      ref={ref}
      className="ax-card-wrap"
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      data-lit="off"
      data-no-ping
    >
      <div className="ax-card">{children}</div>
      <span aria-hidden className="ax-bracket ax-bracket-tl">
        <span className="ax-lock-label">Target locked</span>
      </span>
      <span aria-hidden className="ax-bracket ax-bracket-tr" />
      <span aria-hidden className="ax-bracket ax-bracket-bl" />
      <span aria-hidden className="ax-bracket ax-bracket-br" />
    </div>
  );
}

export default function LoginPage() {
  return (
    <LoginStage>
      <div className="relative z-10 flex min-h-screen flex-col">
        <header className="flex items-center justify-between px-6 py-5 sm:px-10" data-no-ping>
          <Link href="/" aria-label="Adverix home" className="rounded-md">
            <Logo className="ax-logo" />
          </Link>
          <ThemeToggle />
        </header>

        <main className="flex flex-1 items-center justify-center px-5 pb-10">
          <Card>
            <h1 className="text-[30px] font-semibold leading-[1.12] tracking-[-0.02em]">
              Attack your chatbot <span className="ax-accent-text">before someone else does.</span>
            </h1>
            <p className="mt-3 text-[15px] leading-relaxed text-muted">
              Prompt-injection and data-extraction campaigns against your chatbot&apos;s REST API,
              judged and filed as findings. Sign in with the account your administrator created.
            </p>
            <Suspense>
              <LoginForm />
            </Suspense>
            <p className="mt-6 border-t border-line pt-4 text-center text-xs text-faint">
              Only test systems you have written permission to test.
            </p>
          </Card>
        </main>
      </div>
    </LoginStage>
  );
}
