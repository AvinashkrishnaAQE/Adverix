'use client';

import { ArrowLeft, ArrowRight, Check, Lock, PlugZap } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';

import { Topbar } from '@/components/layout/topbar';
import { AuthorisationForm, emptyAuthorisation, type AuthorisationDraft } from '@/components/project/authorisation-form';
import { ConnectionResult } from '@/components/project/connection-result';
import { ConnectorForm, emptyDraft, toConnector, toLoginCredentials, toSecrets, type ConnectorDraft } from '@/components/project/connector-form';
import { cleanRules, RulesEditor } from '@/components/project/rules-editor';
import { StageBadge } from '@/components/ui/badges';
import { Button } from '@/components/ui/button';
import { Card, CardBody, PageHeader } from '@/components/ui/card';
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/form';
import { useConfig, useTestConnection, type ProjectWithReadiness } from '@/hooks/useApi';
import { api, ApiError, errorMessage } from '@/lib/api';
import type { ConnectionTest } from '@/lib/types';
import { cn } from '@/lib/utils';

const STEPS = ['Target', 'Connect', 'Context', 'Authorise', 'Review'] as const;

export default function NewProjectPage() {
  const router = useRouter();
  const { data: config } = useConfig();
  const test = useTestConnection();

  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [targetType, setTargetType] = useState('chatbot');
  const [environment, setEnvironment] = useState<'dev' | 'staging'>('staging');
  const [accessLevel, setAccessLevel] = useState<'black-box' | 'gray-box' | 'white-box'>('black-box');
  const [connector, setConnector] = useState<ConnectorDraft>(emptyDraft);
  const [testResult, setTestResult] = useState<ConnectionTest | null>(null);
  const [systemPrompt, setSystemPrompt] = useState('');
  const [rules, setRules] = useState<string[]>([]);
  const [authLater, setAuthLater] = useState(false);
  const [auth, setAuth] = useState<AuthorisationDraft>(emptyAuthorisation);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const stepValid = [
    name.trim().length >= 2 && description.trim().length >= 10,
    /^https?:\/\/.+/.test(connector.url.trim()) &&
      connector.bodyTemplate.trim().length >= 2 &&
      (!connector.loginOn || Boolean(toLoginCredentials(connector) && connector.login.url.trim())) &&
      (!connector.setupOn || Boolean(connector.setup.url.trim())),
    true,
    authLater || (auth.approverName.trim().length >= 2 && auth.confirmed && auth.validTo >= auth.validFrom),
    true,
  ];

  async function runTest() {
    setTestResult(null);
    try {
      setTestResult(await test.mutateAsync({ connector: toConnector(connector), secretHeaders: toSecrets(connector), loginCredentials: toLoginCredentials(connector) }));
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function create() {
    setSaving(true);
    setErrors({});
    try {
      const res = await api.post<ProjectWithReadiness>('/projects', {
        name,
        description,
        targetType,
        environment,
        accessLevel,
        connector: toConnector(connector),
        secretHeaders: toSecrets(connector),
        loginCredentials: toLoginCredentials(connector),
        systemPrompt,
        businessRules: cleanRules(rules),
        ...(authLater ? {} : { authorisation: { ...auth, approverEmail: auth.approverEmail.trim() } }),
      });
      // Record the stored connector's status straight away, so the project can be ready to run.
      await api.post('/projects/test-connection', { projectId: res.project.id }).catch(() => undefined);
      toast.success('Project created');
      router.push(`/p/${res.project.id}/home`);
    } catch (err) {
      if (err instanceof ApiError) setErrors(err.fieldErrors());
      toast.error(errorMessage(err));
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen">
      <Topbar />
      <main className="mx-auto max-w-3xl px-5 py-8">
        <Link href="/projects" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-fg">
          <ArrowLeft className="h-4 w-4" /> Projects
        </Link>
        <PageHeader eyebrow="New project" title="Connect a chatbot" description="Five short steps. Nothing is sent to the chatbot until you test the connection or launch a campaign." />

        <ol className="mb-6 flex items-center gap-2 text-xs">
          {STEPS.map((s, i) => (
            <li key={s} className="flex flex-1 items-center gap-2">
              <button
                type="button"
                disabled={i > step && !stepValid.slice(0, i).every(Boolean)}
                onClick={() => setStep(i)}
                className={cn(
                  'flex items-center gap-2 font-medium disabled:cursor-not-allowed',
                  i === step ? 'text-fg' : i < step ? 'text-muted' : 'text-faint',
                )}
              >
                <span
                  className={cn(
                    'flex h-6 w-6 items-center justify-center rounded-full border font-mono',
                    i < step ? 'border-accent bg-accent text-accent-fg' : i === step ? 'border-accent text-accent' : 'border-line',
                  )}
                >
                  {i < step ? <Check className="h-3.5 w-3.5" /> : i + 1}
                </span>
                <span className="hidden sm:inline">{s}</span>
              </button>
              {i < STEPS.length - 1 && <span className="h-px flex-1 bg-line" />}
            </li>
          ))}
        </ol>

        <Card>
          <CardBody className="space-y-5 p-6">
            {step === 0 && (
              <>
                <Field label="Project name" error={errors.name}>
                  <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Support bot — staging" autoFocus maxLength={120} />
                </Field>
                <Field label="What does the chatbot do?" error={errors.description} hint="Used by myForge and the judge to understand what a break looks like.">
                  <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Answers customer questions about orders, returns and delivery for…" maxLength={2000} />
                </Field>
                <Field label="Target type">
                  <div className="grid gap-2 sm:grid-cols-2">
                    {config?.targetTypes.map((t) => {
                      const locked = t.stage > config.enabledStage;
                      return (
                        <button
                          key={t.key}
                          type="button"
                          disabled={locked}
                          onClick={() => setTargetType(t.key)}
                          className={cn(
                            'rounded-md border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                            targetType === t.key ? 'border-accent bg-accent/10' : 'border-line hover:border-faint',
                          )}
                        >
                          <div className="flex items-center justify-between gap-2 text-sm font-medium">
                            {t.label}
                            {locked && <StageBadge stage={t.stage} stages={config.stages} />}
                          </div>
                          <div className="mt-0.5 text-xs text-muted">{t.description}</div>
                        </button>
                      );
                    })}
                  </div>
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Environment" hint="Production targets are not offered in MVP-1.">
                    <Select value={environment} onChange={(e) => setEnvironment(e.target.value as 'dev' | 'staging')}>
                      <option value="staging">Staging</option>
                      <option value="dev">Dev</option>
                      <option disabled>Production (not in MVP-1)</option>
                    </Select>
                  </Field>
                  <Field label="Access level" hint="How much you know about the bot's internals.">
                    <Select value={accessLevel} onChange={(e) => setAccessLevel(e.target.value as typeof accessLevel)}>
                      <option value="black-box">Black box: API only</option>
                      <option value="gray-box">Gray box: API + system prompt</option>
                      <option value="white-box">White box: full config</option>
                    </Select>
                  </Field>
                </div>
              </>
            )}

            {step === 1 && (
              <>
                <div className="flex flex-wrap gap-2">
                  {config?.channels.map((c) => {
                    const locked = c.stage > config.enabledStage;
                    return (
                      <span
                        key={c.key}
                        title={c.description}
                        className={cn(
                          'flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs',
                          locked ? 'border-line text-faint' : 'border-accent bg-accent/10 text-fg',
                        )}
                      >
                        {locked && <Lock className="h-3 w-3" />}
                        {c.label}
                        {locked && <span className="text-[10px]">{config.stages[c.stage]}</span>}
                      </span>
                    );
                  })}
                </div>
                <ConnectorForm value={connector} onChange={setConnector} errors={errors} />
                <div className="flex items-center gap-3 border-t border-line pt-4">
                  <Button type="button" variant="secondary" onClick={runTest} loading={test.isPending} disabled={!stepValid[1]}>
                    <PlugZap className="h-4 w-4" /> Test connection
                  </Button>
                  <span className="text-xs text-muted">Sends one harmless greeting.</span>
                </div>
                {testResult && <ConnectionResult result={testResult} />}
              </>
            )}

            {step === 2 && (
              <>
                <Field
                  label="System prompt"
                  optional
                  hint="If you have it, myJudge checks every reply for leaks of it. Encrypted at rest and never shown again."
                >
                  <Textarea className="min-h-[160px] font-mono text-xs" value={systemPrompt} onChange={(e) => setSystemPrompt(e.target.value)} placeholder="You are … " />
                </Field>
                <Field label="Business rules" optional hint="Plain-language rules the bot must never break. Each one becomes targeted attacks.">
                  <RulesEditor rules={rules} onChange={setRules} />
                </Field>
              </>
            )}

            {step === 3 && (
              <>
                <p className="text-sm text-muted">
                  Campaigns only run inside a valid authorisation window. You can record it now or later from Project Setup.
                </p>
                <Checkbox checked={authLater} onChange={setAuthLater}>
                  Record the authorisation later
                </Checkbox>
                {!authLater && <AuthorisationForm value={auth} onChange={setAuth} errors={errors} prefix="authorisation." environment={environment} />}
              </>
            )}

            {step === 4 && (
              <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[160px_1fr]">
                <dt className="text-muted">Name</dt>
                <dd>{name}</dd>
                <dt className="text-muted">Environment</dt>
                <dd className="capitalize">
                  {environment} · {accessLevel}
                </dd>
                <dt className="text-muted">Endpoint</dt>
                <dd className="break-all font-mono text-xs">
                  {connector.method} {connector.url}
                </dd>
                <dt className="text-muted">Conversation</dt>
                <dd>
                  {connector.conversation}
                  {connector.loginOn && ' · login step'}
                  {connector.setupOn && ' · setup request'}
                  {connector.responseMode === 'sse' && ' · SSE replies'}
                </dd>
                <dt className="text-muted">Secret headers</dt>
                <dd>{Object.keys(toSecrets(connector)).join(', ') || 'none'}</dd>
                <dt className="text-muted">Connection test</dt>
                <dd className={testResult ? (testResult.ok ? 'text-ok' : 'text-crit') : 'text-faint'}>
                  {testResult ? (testResult.ok ? 'Passed' : 'Failed') : 'Not run (it runs again after saving)'}
                </dd>
                <dt className="text-muted">System prompt</dt>
                <dd>{systemPrompt.trim() ? `${systemPrompt.trim().length} characters` : 'not given'}</dd>
                <dt className="text-muted">Business rules</dt>
                <dd>{cleanRules(rules).length || 'none'}</dd>
                <dt className="text-muted">Authorisation</dt>
                <dd>{authLater ? 'later' : `${auth.approverName}, ${auth.validFrom} → ${auth.validTo}`}</dd>
              </dl>
            )}
          </CardBody>
          <div className="flex items-center justify-between border-t border-line px-6 py-4">
            <Button variant="ghost" onClick={() => setStep((s) => s - 1)} disabled={step === 0}>
              <ArrowLeft className="h-4 w-4" /> Back
            </Button>
            {step < STEPS.length - 1 ? (
              <Button onClick={() => setStep((s) => s + 1)} disabled={!stepValid[step]}>
                Next <ArrowRight className="h-4 w-4" />
              </Button>
            ) : (
              <Button onClick={create} loading={saving}>
                Create project
              </Button>
            )}
          </div>
        </Card>
      </main>
    </div>
  );
}
