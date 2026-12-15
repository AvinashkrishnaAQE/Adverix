'use client';

import { ArrowLeft, ArrowRight, Mail, MailCheck } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';

import { api, errorMessage } from '@/lib/api';

import { AuthShell, FieldInput, MagneticButton } from '../login/auth-ui';

const MINUTES = 30;

function ForgotForm() {
  const params = useSearchParams();
  const [email, setEmail] = useState(params.get('email') ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.post('/auth/forgot', { email: email.trim() });
      setSentTo(email.trim());
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (sentTo)
    return (
      <div className="mt-6 space-y-4" role="status">
        <div className="flex items-start gap-3 rounded-lg border border-ok/40 bg-ok/10 px-4 py-3">
          <MailCheck className="mt-0.5 h-5 w-5 shrink-0 text-ok" />
          <p className="text-sm leading-relaxed">
            If an account exists for <span className="font-medium">{sentTo}</span>, we&apos;ve sent
            it a link to reset the password. The link works once, for {MINUTES} minutes.
          </p>
        </div>
        <p className="text-sm text-muted">
          Nothing after a few minutes? Check your spam folder, or{' '}
          <button
            type="button"
            onClick={() => setSentTo(null)}
            className="font-medium text-accent hover:underline"
          >
            try again
          </button>
          .
        </p>
      </div>
    );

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
      {error && (
        <p
          role="alert"
          className="rounded-lg border border-crit/40 bg-crit/10 px-3 py-2 text-sm text-crit"
        >
          {error}
        </p>
      )}
      <div className="pt-2">
        <MagneticButton busy={busy} busyLabel="Sending…">
          Email me a reset link <ArrowRight className="h-4 w-4" strokeWidth={2} />
        </MagneticButton>
      </div>
    </form>
  );
}

export default function ForgotPasswordPage() {
  return (
    <AuthShell>
      <h1 className="text-[28px] font-semibold leading-[1.15] tracking-[-0.02em]">
        Forgot your password?
      </h1>
      <p className="mt-3 text-[15px] leading-relaxed text-muted">
        Type the email you sign in with. We&apos;ll send a link to choose a new password.
      </p>
      <Suspense>
        <ForgotForm />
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
