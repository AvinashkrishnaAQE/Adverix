'use client';

import { Check, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';

import { Logo } from '@/components/layout/logo';
import { ThemeToggle } from '@/components/layout/topbar';

import { LoginStage } from './login-stage';
import './login.css';

/* Pieces shared by the sign-in, forgot-password and reset-password pages. */

export const prefersReduced = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Tracks the pointer over a still wrapper and writes local coordinates (and a -1..1 offset) as CSS variables. */
export function usePointerVars() {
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

export function FieldInput({
  id,
  label,
  icon: Icon,
  end,
  labelEnd,
  ...input
}: {
  id: string;
  label: string;
  icon: LucideIcon;
  end?: ReactNode;
  /** Shown on the label line, at the right (e.g. "Forgot password?"). */
  labelEnd?: ReactNode;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        {labelEnd}
      </div>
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
export function MagneticButton({
  busy,
  granted = false,
  busyLabel = 'Signing in…',
  children,
}: {
  busy: boolean;
  granted?: boolean;
  busyLabel?: string;
  children: ReactNode;
}) {
  const label = granted ? (
    <>
      Access granted <Check className="h-4 w-4" strokeWidth={2.2} />
    </>
  ) : busy ? (
    busyLabel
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

export function Card({ children }: { children: ReactNode }) {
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

/** The sign-in backdrop, header and a centred card. */
export function AuthShell({ children }: { children: ReactNode }) {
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
          <Card>{children}</Card>
        </main>
      </div>
    </LoginStage>
  );
}
