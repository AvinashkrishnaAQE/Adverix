'use client';

import { ArrowRight } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';

import { Logo } from '@/components/layout/logo';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';
import { api, errorMessage } from '@/lib/api';

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.post('/auth/login', { email, password });
      const next = params.get('next');
      // Only same-site paths, never an absolute URL from the query string.
      router.replace(next && next.startsWith('/') && !next.startsWith('//') ? next : '/projects');
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Email" htmlFor="email">
        <Input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
      </Field>
      <Field label="Password" htmlFor="password">
        <Input
          id="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </Field>
      {error && <p className="rounded-md border border-crit/40 bg-crit/10 px-3 py-2 text-sm text-crit">{error}</p>}
      <Button type="submit" className="w-full" size="lg" loading={busy}>
        Sign in <ArrowRight className="h-4 w-4" />
      </Button>
    </form>
  );
}

export default function LoginPage() {
  return (
    <main className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <section className="grid-bg relative hidden flex-col justify-between overflow-hidden border-r border-line p-10 lg:flex">
        <Logo />
        <div className="max-w-md">
          <div className="label-caps mb-3 text-accent">AI adversarial testing</div>
          <h1 className="text-4xl font-semibold leading-tight tracking-tight">
            Attack your chatbot
            <br />
            before someone else does.
          </h1>
          <p className="mt-4 text-muted">
            Adverix runs prompt-injection and data-extraction campaigns against your LLM chatbot&apos;s REST API, judges every reply
            and files reproducible findings with evidence.
          </p>
          <div className="mt-8 grid grid-cols-3 gap-3 font-mono text-xs">
            {[
              ['A1', 'Injection & jailbreaks'],
              ['A3', 'Prompt & data extraction'],
              ['API', 'REST channel'],
            ].map(([k, v]) => (
              <div key={k} className="rounded-md border border-line bg-surface/80 px-3 py-2">
                <div className="font-semibold text-accent">{k}</div>
                <div className="mt-0.5 text-muted">{v}</div>
              </div>
            ))}
          </div>
        </div>
        <p className="text-xs text-faint">Only test systems you have written permission to test.</p>
      </section>

      <section className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <Logo />
          </div>
          <h2 className="text-xl font-semibold">Sign in</h2>
          <p className="mb-6 mt-1 text-sm text-muted">Use the account your administrator created.</p>
          <Suspense>
            <LoginForm />
          </Suspense>
        </div>
      </section>
    </main>
  );
}
