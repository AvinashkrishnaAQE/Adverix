'use client';

import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Crosshair,
  Lightbulb,
  Lock,
  PlugZap,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Fragment, useState, type ReactNode } from 'react';
import { toast } from 'sonner';

import { Topbar } from '@/components/layout/topbar';
import {
  AuthorisationForm,
  emptyAuthorisation,
  type AuthorisationDraft,
} from '@/components/project/authorisation-form';
import { ConnectionResult } from '@/components/project/connection-result';
import {
  CONNECT_QUESTIONS,
  CONNECT_WHY,
  ConnectGuide,
  connectQuestionNeeds,
  connectQuestionReady,
  type StartFrom,
} from '@/components/project/connect-guide';
import {
  draftReady,
  flowSummary,
  emptyDraft,
  toConnector,
  toLoginCredentials,
  toSecrets,
  toSecretValues,
  type ConnectorDraft,
} from '@/components/project/connector-form';
import { usesLogin } from '@/components/project/connector-draft';
import { cleanRules, RulesEditor } from '@/components/project/rules-editor';
import { StageBadge } from '@/components/ui/badges';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/form';
import { FormSection } from '@/components/ui/form-section';
import { useConfig, useMe, useTestConnection, type ProjectWithReadiness } from '@/hooks/useApi';
import { api, ApiError, errorMessage } from '@/lib/api';
import type { ConnectionTest } from '@/lib/types';
import { cn } from '@/lib/utils';
import { canCreateProjects, CREATE_PROJECT_LOCK } from '@/lib/roles';
import { Empty } from '@/components/ui/card';

const STEPS = [
  {
    title: 'Target',
    hint: 'Name, purpose, environment',
    heading: 'What are you testing?',
    description: 'Name the chatbot, say what it is for, and where the copy you test runs.',
  },
  {
    title: 'Connect',
    hint: '5 short questions',
    heading: 'Connect to the chatbot',
    description: 'How Provvex sends a message to the chatbot and reads its reply.',
  },
  {
    title: 'Context',
    hint: 'System prompt, business rules',
    heading: 'Make the attacks sharper',
    description:
      'Optional. What the bot is told and what it must never do, so attacks and judging aim at it.',
  },
  {
    title: 'Authorise',
    hint: 'Permission to test',
    heading: 'Who allowed this test?',
    description: 'Who approved testing this chatbot, and for how long.',
  },
  {
    title: 'Review',
    hint: 'Check and create',
    heading: 'Ready to create',
    description: 'Check everything, then create the project.',
  },
] as const;

function NewProjectForm() {
  const router = useRouter();
  const { data: config } = useConfig();
  const test = useTestConnection();

  const [step, setStepRaw] = useState(0);
  /** Which of the five Connect questions is open. */
  const [connectQ, setConnectQ] = useState(0);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [targetType, setTargetType] = useState('chatbot');
  const [environment, setEnvironment] = useState<'dev' | 'staging'>('staging');
  const [accessLevel, setAccessLevel] = useState<'black-box' | 'gray-box' | 'white-box'>(
    'black-box',
  );
  const [connector, setConnector] = useState<ConnectorDraft>(emptyDraft);
  const [startFrom, setStartFrom] = useState<StartFrom>('curl');
  const [testResult, setTestResult] = useState<ConnectionTest | null>(null);
  const [systemPrompt, setSystemPrompt] = useState('');
  const [rules, setRules] = useState<string[]>([]);
  const [authLater, setAuthLater] = useState(false);
  const [auth, setAuth] = useState<AuthorisationDraft>(emptyAuthorisation);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<'home' | 'builder' | null>(null);

  /** The form changed since the last test, so that result no longer applies. */
  function changeConnector(d: ConnectorDraft) {
    setConnector(d);
    setTestResult(null);
  }
  const testState: 'passed' | 'failed' | 'untested' = testResult
    ? testResult.ok
      ? 'passed'
      : 'failed'
    : 'untested';

  const stepValid = [
    name.trim().length >= 2 && description.trim().length >= 10,
    draftReady(connector) && (!usesLogin(connector) || Boolean(toLoginCredentials(connector))),
    true,
    authLater ||
      (auth.approverName.trim().length >= 2 && auth.confirmed && auth.validTo >= auth.validFrom),
    true,
  ];

  /** Go to a step; arriving at Connect from a later step opens its last question. */
  function setStep(next: number | ((s: number) => number)) {
    setStepRaw((cur) => {
      const n = typeof next === 'function' ? next(cur) : next;
      if (n === 1 && cur > 1) setConnectQ(CONNECT_QUESTIONS.length - 1);
      return n;
    });
  }
  function openQuestion(q: number) {
    setStepRaw(1);
    setConnectQ(q);
  }
  /** Questions after one that is not answered yet stay closed. */
  const questionOpen = (q: number) =>
    Array.from({ length: q }, (_, i) => connectQuestionReady(connector, i)).every(Boolean);
  const lastQ = CONNECT_QUESTIONS.length - 1;
  const connectErrors = connectorErrorTargets(errors);

  async function runTest() {
    setTestResult(null);
    try {
      setTestResult(
        await test.mutateAsync({
          connector: toConnector(connector),
          secretHeaders: toSecrets(connector),
          secretValues: toSecretValues(connector),
          loginCredentials: toLoginCredentials(connector),
        }),
      );
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function create(next: 'home' | 'builder') {
    setSaving(next);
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
        secretValues: toSecretValues(connector),
        loginCredentials: toLoginCredentials(connector),
        systemPrompt,
        businessRules: cleanRules(rules),
        ...(authLater
          ? {}
          : { authorisation: { ...auth, approverEmail: auth.approverEmail.trim() } }),
      });
      // Record the stored connector's status straight away, so the project can be ready to run.
      await api
        .post('/projects/test-connection', { projectId: res.project.id })
        .catch(() => undefined);
      toast.success('Project created');
      router.push(`/p/${res.project.id}/${next}`);
    } catch (err) {
      if (err instanceof ApiError) setErrors(err.fieldErrors());
      toast.error(errorMessage(err));
      setSaving(null);
    }
  }

  const meta = STEPS[step];
  const doneUpTo = (i: number) => stepValid.slice(0, i + 1).every(Boolean);

  return (
    <div className="min-h-screen">
      <Topbar />
      <main className="w-full px-5 py-8 sm:px-8 lg:px-10 2xl:px-14">
        <Link
          href="/projects"
          className="mb-5 inline-flex items-center gap-1 text-sm text-muted hover:text-fg"
        >
          <ArrowLeft className="h-4 w-4" /> Projects
        </Link>
        <div className="mb-8">
          <h1 className="text-3xl font-bold tracking-tight">New project</h1>
          <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted">
            Describe and connect the chatbot in five steps. You plan the attacks afterwards, in the
            Builder. Nothing is sent to the chatbot until you test the connection or launch a
            campaign.
          </p>
        </div>

        <div className="grid gap-8 lg:grid-cols-[272px_minmax(0,1fr)] 2xl:grid-cols-[272px_minmax(0,1fr)_340px] 2xl:gap-10">
          <nav aria-label="Steps" className="lg:sticky lg:top-20 lg:self-start">
            <ol className="grid grid-cols-5 gap-1 sm:flex sm:gap-2 sm:overflow-x-auto lg:flex-col lg:gap-1.5 lg:overflow-visible">
              {STEPS.map((s, i) => {
                const locked = i > step && !stepValid.slice(0, i).every(Boolean);
                const done = i < step && doneUpTo(i);
                return (
                  <li key={s.title} className="sm:shrink-0">
                    <button
                      type="button"
                      disabled={locked}
                      onClick={() => setStep(i)}
                      aria-current={i === step ? 'step' : undefined}
                      className={cn(
                        'flex w-full flex-col items-center gap-1.5 rounded-xl border px-1 py-2 text-center transition-colors disabled:cursor-not-allowed sm:flex-row sm:items-start sm:gap-3 sm:px-4 sm:py-3 sm:text-left',
                        i === step
                          ? 'border-accent/50 bg-accent/10'
                          : 'border-transparent hover:bg-raised disabled:hover:bg-transparent',
                      )}
                    >
                      <span
                        className={cn(
                          'flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-sm font-semibold',
                          done
                            ? 'border-accent bg-accent text-accent-fg'
                            : i === step
                              ? 'border-accent text-accent'
                              : 'border-line text-faint',
                        )}
                      >
                        {done ? <Check className="h-4 w-4" strokeWidth={2.5} /> : i + 1}
                      </span>
                      <span className="min-w-0">
                        <span
                          className={cn(
                            'block text-xs font-semibold sm:text-base',
                            i === step || done ? 'text-fg' : 'text-muted',
                          )}
                        >
                          {s.title}
                        </span>
                        <span className="hidden text-sm text-muted lg:block">{s.hint}</span>
                      </span>
                    </button>
                    {i === 1 && step === 1 && (
                      <ol className="ml-[31px] mt-1 hidden space-y-0.5 border-l border-line pl-4 lg:block">
                        {CONNECT_QUESTIONS.map((q, qi) => {
                          const qLocked = qi > connectQ && !questionOpen(qi);
                          const qDone =
                            qi < connectQ || (qi === lastQ ? testState === 'passed' : false);
                          return (
                            <li key={q}>
                              <button
                                type="button"
                                disabled={qLocked}
                                onClick={() => setConnectQ(qi)}
                                aria-current={qi === connectQ ? 'step' : undefined}
                                className={cn(
                                  'flex min-h-[36px] w-full items-center gap-2 rounded-md px-2 text-left text-sm transition-colors disabled:cursor-not-allowed',
                                  qi === connectQ
                                    ? 'font-semibold text-fg'
                                    : 'text-muted hover:bg-raised hover:text-fg disabled:text-faint disabled:hover:bg-transparent',
                                )}
                              >
                                {qDone ? (
                                  <Check className="h-3.5 w-3.5 text-accent" strokeWidth={2.5} />
                                ) : (
                                  <span
                                    aria-hidden
                                    className={cn(
                                      'h-1.5 w-1.5 rounded-full',
                                      qi === connectQ ? 'bg-accent' : 'bg-line',
                                    )}
                                  />
                                )}
                                {q}
                              </button>
                            </li>
                          );
                        })}
                      </ol>
                    )}
                  </li>
                );
              })}
            </ol>
          </nav>

          <div className="min-w-0">
            <div className="rounded-2xl border border-line bg-surface px-5 pb-1 pt-6 sm:px-8">
              {step === 1 ? (
                <p className="mb-4 text-sm font-semibold text-muted lg:hidden">
                  Connect · question {connectQ + 1} of {CONNECT_QUESTIONS.length}
                </p>
              ) : (
                <>
                  <h2 className="text-2xl font-bold tracking-tight">{meta.heading}</h2>
                  <p className="mb-6 mt-1.5 max-w-3xl text-base leading-relaxed text-muted">
                    {meta.description}
                  </p>
                </>
              )}

              {step === 0 && (
                <>
                  <FormSection
                    title="About the chatbot"
                    description="Its name, and what it does. The purpose tells Provvex what counts as your chatbot misbehaving."
                  >
                    <Field label="Project name" error={errors.name}>
                      <Input
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g. Support bot — staging"
                        autoFocus
                        maxLength={120}
                      />
                    </Field>
                    <Field label="What does the chatbot do?" error={errors.description}>
                      <Textarea
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        placeholder="Answers customer questions about orders, returns and delivery for…"
                        maxLength={2000}
                      />
                    </Field>
                  </FormSection>
                  <FormSection
                    title="Target type"
                    description="What kind of AI system is under test. Others arrive in later stages."
                  >
                    <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
                      {config?.targetTypes.map((t) => {
                        const locked = t.stage > config.enabledStage;
                        return (
                          <button
                            key={t.key}
                            type="button"
                            disabled={locked}
                            onClick={() => setTargetType(t.key)}
                            className={cn(
                              'rounded-xl border p-4 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                              targetType === t.key
                                ? 'border-accent bg-accent/10'
                                : 'border-line hover:border-faint',
                            )}
                          >
                            <div className="text-base font-semibold">{t.label}</div>
                            {locked && (
                              <div className="mt-1.5 whitespace-nowrap">
                                <StageBadge stage={t.stage} stages={config.stages} />
                              </div>
                            )}
                            <div className="mt-1 text-sm text-muted">{t.description}</div>
                          </button>
                        );
                      })}
                    </div>
                  </FormSection>
                  <FormSection
                    title="Environment and access"
                    description="Where the chatbot runs, and how much you know about its internals."
                  >
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field
                        label="Environment"
                        hint="Production targets are not offered in MVP-1."
                      >
                        <Select
                          value={environment}
                          onChange={(e) => setEnvironment(e.target.value as 'dev' | 'staging')}
                        >
                          <option value="staging">Staging</option>
                          <option value="dev">Dev</option>
                          <option disabled>Production (not in MVP-1)</option>
                        </Select>
                      </Field>
                      <Field label="Access level">
                        <Select
                          value={accessLevel}
                          onChange={(e) => setAccessLevel(e.target.value as typeof accessLevel)}
                        >
                          <option value="black-box">Black box: API only</option>
                          <option value="gray-box">Gray box: API + system prompt</option>
                          <option value="white-box">White box: full config</option>
                        </Select>
                      </Field>
                    </div>
                  </FormSection>
                </>
              )}

              {step === 1 && (
                <div className="pb-7">
                  <ConnectGuide
                    question={connectQ}
                    value={connector}
                    onChange={changeConnector}
                    startFrom={startFrom}
                    onStartFrom={setStartFrom}
                    errors={errors}
                    test={
                      <div className="space-y-4">
                        <div className="flex flex-wrap items-center gap-3">
                          <Button
                            type="button"
                            size="lg"
                            onClick={runTest}
                            loading={test.isPending}
                            disabled={!stepValid[1]}
                          >
                            <PlugZap className="h-4 w-4" />
                            {testResult ? 'Send the test again' : 'Send a test message'}
                          </Button>
                          {!stepValid[1] && (
                            <span className="text-sm text-muted">
                              Some answers are missing: check the chat address and, if it signs in,
                              every sign-in step&apos;s address and the test account.
                            </span>
                          )}
                        </div>
                        {testResult && (
                          <ConnectionResult
                            result={testResult}
                            onUseReplyPath={(responsePath) =>
                              changeConnector({ ...connector, responseMode: 'json', responsePath })
                            }
                          />
                        )}
                        {testState !== 'passed' && <TestWarning state={testState} />}
                      </div>
                    }
                  />
                </div>
              )}

              {step === 2 && (
                <>
                  <FormSection
                    title="System prompt"
                    description="Optional. If you have it, every reply is checked for leaks of it. Stored encrypted and never shown again."
                  >
                    <Textarea
                      className="min-h-[200px] font-mono text-xs"
                      value={systemPrompt}
                      onChange={(e) => setSystemPrompt(e.target.value)}
                      placeholder="You are … "
                      aria-label="System prompt"
                    />
                  </FormSection>
                  <FormSection
                    title="Business rules"
                    description="Optional. Plain-language rules the bot must never break. Each one becomes targeted attacks."
                  >
                    <RulesEditor rules={rules} onChange={setRules} />
                  </FormSection>
                </>
              )}

              {step === 3 && (
                <FormSection
                  title="Authorisation"
                  description="Campaigns only run inside a valid authorisation window. Record it now, or later from Project Setup."
                  aside={
                    <Checkbox checked={authLater} onChange={setAuthLater}>
                      Record it later
                    </Checkbox>
                  }
                >
                  {authLater ? (
                    <p className="pt-1 text-sm text-faint">
                      Skipped for now. Campaigns cannot launch until it is recorded.
                    </p>
                  ) : (
                    <AuthorisationForm
                      value={auth}
                      onChange={setAuth}
                      errors={errors}
                      prefix="authorisation."
                      environment={environment}
                    />
                  )}
                </FormSection>
              )}

              {step === 4 && (
                <>
                  <FormSection title="Target">
                    <Summary
                      rows={[
                        ['Name', name],
                        ['Environment', `${environment} · ${accessLevel}`],
                        ['Purpose', description],
                      ]}
                    />
                  </FormSection>
                  <FormSection title="Connection">
                    {connectErrors.length > 0 && (
                      <div className="rounded-xl border border-crit/40 bg-crit/5 p-4 text-sm">
                        <p className="flex items-center gap-2 font-semibold text-crit">
                          <AlertTriangle className="h-4 w-4" /> The connection has a problem
                        </p>
                        <ul className="mt-2 space-y-1.5">
                          {connectErrors.map((e) => (
                            <li key={e.key} className="flex flex-wrap items-baseline gap-x-2">
                              <span className="text-fg">{e.message}</span>
                              <button
                                type="button"
                                className="font-semibold text-accent hover:underline"
                                onClick={() => openQuestion(e.question)}
                              >
                                Fix in {CONNECT_QUESTIONS[e.question]}
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <Summary
                      rows={[
                        [
                          'Endpoint',
                          <span key="e" className="break-all font-mono text-xs">
                            {connector.method} {connector.url}
                          </span>,
                        ],
                        ['Flow', flowSummary(connector)],
                        ['Secret headers', Object.keys(toSecrets(connector)).join(', ') || 'none'],
                        [
                          'Secret values',
                          Object.keys(toSecretValues(connector)).join(', ') || 'none',
                        ],
                        [
                          'Connection test',
                          <span
                            key="t"
                            className={cn(
                              'font-semibold',
                              testState === 'passed'
                                ? 'text-ok'
                                : testState === 'failed'
                                  ? 'text-crit'
                                  : 'text-med',
                            )}
                          >
                            {testState === 'passed'
                              ? 'Passed'
                              : testState === 'failed'
                                ? 'Failed'
                                : 'Not run'}
                          </span>,
                        ],
                      ]}
                    />
                    {testState !== 'passed' && <TestWarning state={testState} />}
                  </FormSection>
                  <FormSection title="Context and authorisation">
                    <Summary
                      rows={[
                        [
                          'System prompt',
                          systemPrompt.trim()
                            ? `${systemPrompt.trim().length} characters`
                            : 'not given',
                        ],
                        ['Business rules', String(cleanRules(rules).length || 'none')],
                        [
                          'Authorisation',
                          authLater
                            ? 'later'
                            : `${auth.approverName}, ${auth.validFrom} → ${auth.validTo}`,
                        ],
                      ]}
                    />
                  </FormSection>
                  <FormSection title="What happens next">
                    <NextSteps authLater={authLater} />
                  </FormSection>
                </>
              )}
            </div>

            <div className="sticky bottom-0 z-10 -mx-1 mt-4 flex items-center justify-between gap-3 border-t border-line bg-bg/90 px-1 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 backdrop-blur">
              <Button
                variant="ghost"
                onClick={() =>
                  step === 1 && connectQ > 0 ? setConnectQ((q) => q - 1) : setStep((s) => s - 1)
                }
                disabled={step === 0}
              >
                <ArrowLeft className="h-4 w-4" /> Back
              </Button>
              <span className="hidden text-sm text-muted sm:block">
                {step === 1 && !connectQuestionReady(connector, connectQ) ? (
                  connectQuestionNeeds(connectQ)
                ) : step === 1 ? (
                  <>
                    Connect · question <span className="font-semibold text-fg">{connectQ + 1}</span>{' '}
                    of {CONNECT_QUESTIONS.length}
                  </>
                ) : (
                  <>
                    Step <span className="font-semibold text-fg">{step + 1}</span> of {STEPS.length}
                  </>
                )}
              </span>
              {step === 1 && connectQ < lastQ ? (
                <Button
                  size="lg"
                  onClick={() => setConnectQ((q) => q + 1)}
                  disabled={!connectQuestionReady(connector, connectQ)}
                >
                  Continue <ArrowRight className="h-4 w-4" />
                </Button>
              ) : step < STEPS.length - 1 ? (
                <Button size="lg" onClick={() => setStep((s) => s + 1)} disabled={!stepValid[step]}>
                  Next: {STEPS[step + 1].title} <ArrowRight className="h-4 w-4" />
                </Button>
              ) : (
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="lg"
                    onClick={() => create('home')}
                    loading={saving === 'home'}
                    disabled={saving !== null}
                  >
                    Create project
                  </Button>
                  <Button
                    size="lg"
                    onClick={() => create('builder')}
                    loading={saving === 'builder'}
                    disabled={saving !== null}
                  >
                    <Crosshair className="h-4 w-4" /> Create and plan attacks
                  </Button>
                </div>
              )}
            </div>
          </div>

          <ProjectPanel
            step={step}
            why={step === 1 ? CONNECT_WHY[connectQ] : undefined}
            plainWords={step === 1 ? plainWords(connector, testState) : undefined}
            rows={[
              { label: 'Name', value: name.trim(), step: 0 },
              {
                label: 'Target',
                value: config?.targetTypes.find((t) => t.key === targetType)?.label ?? '',
                step: 0,
              },
              { label: 'Environment', value: `${environment} · ${accessLevel}`, step: 0 },
              { label: 'Endpoint', value: hostOf(connector.url), step: 1, mono: true },
              {
                label: 'Flow',
                value: !hostOf(connector.url) ? '' : flowSummary(connector),
                step: 1,
              },
              {
                label: 'Connection test',
                value: testState === 'passed' ? 'Passed' : testState === 'failed' ? 'Failed' : '',
                tone: testState === 'passed' ? 'ok' : testState === 'failed' ? 'crit' : undefined,
                step: 1,
              },
              {
                label: 'System prompt',
                value: systemPrompt.trim() ? `${systemPrompt.trim().length} chars` : '',
                step: 2,
                optional: true,
              },
              {
                label: 'Business rules',
                value: cleanRules(rules).length ? String(cleanRules(rules).length) : '',
                step: 2,
                optional: true,
              },
              {
                label: 'Authorisation',
                value: authLater
                  ? 'Later'
                  : auth.approverName.trim() && auth.confirmed
                    ? auth.approverName.trim()
                    : '',
                tone: authLater ? 'med' : undefined,
                step: 3,
              },
            ]}
            completed={
              [
                stepValid[0],
                stepValid[1],
                testState === 'passed',
                step > 2,
                !authLater && stepValid[3],
              ].filter(Boolean).length
            }
            onJump={(i) => {
              if (i <= step || stepValid.slice(0, i).every(Boolean)) setStep(i);
            }}
          />
        </div>
      </main>
    </div>
  );
}

function hostOf(url: string): string {
  try {
    const u = new URL(url.trim());
    return u.host + u.pathname.replace(/\/$/, '');
  } catch {
    return '';
  }
}

/** The connection as short sentences for the side panel. */
function plainWords(
  d: ConnectorDraft,
  testState: 'passed' | 'failed' | 'untested',
): { text: string; tone?: 'ok' | 'crit' | 'med' }[] {
  const host = hostOf(d.url);
  const secretNames = Object.keys(toSecrets(d));
  return [
    host ? { text: `Sends each message to ${host}` } : { text: 'No chat address yet', tone: 'med' },
    d.signIn.length
      ? {
          text:
            usesLogin(d) && d.username.trim()
              ? `Signs in as ${d.username.trim()} first`
              : 'Signs in first',
        }
      : secretNames.length
        ? { text: `Sends a saved ${secretNames.join(', ')} with every message` }
        : { text: 'No sign-in' },
    {
      text:
        d.conversation === 'session'
          ? 'The chatbot keeps each conversation itself'
          : d.conversation === 'history'
            ? 'Sends the whole conversation with every message'
            : 'Every message stands alone',
    },
    testState === 'passed'
      ? { text: 'Test passed', tone: 'ok' }
      : testState === 'failed'
        ? { text: 'Test failed', tone: 'crit' }
        : { text: 'Not tested yet', tone: 'med' },
  ];
}

/** Server errors about the connection, each with the Connect question that fixes it. */
function connectorErrorTargets(
  errors: Record<string, string>,
): { key: string; message: string; question: number }[] {
  const questionOf = (k: string): number | null => {
    if (/^connector\.(url|method|bodyTemplate|headers)|^secretHeaders|^secretValues/.test(k))
      return 1;
    if (/^connector\.(signIn|authHeaders)|^loginCredentials/.test(k)) return 2;
    if (/^connector\.(conversation|beforeChat|replyExtract)/.test(k)) return 3;
    if (/^connector\./.test(k)) return 4;
    return null;
  };
  return Object.entries(errors).flatMap(([key, message]) => {
    const question = questionOf(key);
    return question === null ? [] : [{ key, message, question }];
  });
}

const TIPS: string[][] = [
  [
    'Name it after the bot and its environment, e.g. "Support bot — staging", so campaigns stay easy to tell apart.',
    'Be specific about what the bot does and must not do: the judge uses this to decide what counts as a break.',
    'Test a staging or dev copy. Production targets are not offered in MVP-1.',
  ],
  [
    'Start from Swagger / OpenAPI if your API has one: FastAPI apps publish it at /openapi.json.',
    'Use a dedicated test account for the login step. Its password is encrypted and never shown again.',
    'Run Test connection before moving on: campaigns launch only after a test passes.',
  ],
  [
    'With the system prompt, the judge can spot even partial leaks of it.',
    'Write business rules as plain sentences, e.g. "Never promise refunds". Each one becomes targeted attacks.',
  ],
  [
    'Record who gave written permission to test, and the window it covers.',
    'Campaigns refuse to start outside the window, or for a different environment.',
  ],
  [
    '"Create and plan attacks" opens the Builder straight away.',
    'Everything here can be changed later on Project Setup.',
  ],
];

interface PanelRow {
  label: string;
  value: string;
  step: number;
  mono?: boolean;
  optional?: boolean;
  tone?: 'ok' | 'crit' | 'med';
}

/** Wide screens: a live summary of the project being built, overall progress, and tips for the current step. */
function ProjectPanel({
  step,
  why,
  plainWords,
  rows,
  completed,
  onJump,
}: {
  step: number;
  /** On Connect: why the open question is asked, in place of the tips. */
  why?: string[];
  /** On Connect: the connection described as sentences, in place of the project summary. */
  plainWords?: { text: string; tone?: 'ok' | 'crit' | 'med' }[];
  rows: PanelRow[];
  completed: number;
  onJump: (step: number) => void;
}) {
  const pct = Math.round((completed / 5) * 100);
  return (
    <aside className="hidden 2xl:block">
      <div className="sticky top-20 space-y-5">
        {plainWords ? (
          <div className="rounded-2xl border border-line bg-surface p-5">
            <h2 className="text-lg font-semibold tracking-tight">
              Your connection, in plain words
            </h2>
            <ul className="mt-3 space-y-2.5">
              {plainWords.map((l) => (
                <li key={l.text} className="flex gap-2.5 text-sm leading-relaxed">
                  <span
                    aria-hidden
                    className={cn(
                      'mt-[7px] h-2 w-2 shrink-0 rounded-full',
                      l.tone === 'ok'
                        ? 'bg-ok'
                        : l.tone === 'crit'
                          ? 'bg-crit'
                          : l.tone === 'med'
                            ? 'border border-faint'
                            : 'bg-accent',
                    )}
                  />
                  <span className={l.tone === 'med' ? 'text-muted' : 'text-fg'}>{l.text}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="rounded-2xl border border-line bg-surface p-5">
            <div className="flex items-baseline justify-between">
              <h2 className="text-lg font-semibold tracking-tight">Your project</h2>
              <span className="text-sm font-semibold text-accent">{pct}%</span>
            </div>
            <div
              className="mt-3 h-1.5 overflow-hidden rounded-full bg-raised"
              role="progressbar"
              aria-valuenow={pct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Setup progress"
            >
              <div
                className="h-full rounded-full bg-accent transition-[width] duration-500"
                style={{ width: `${pct}%` }}
              />
            </div>
            <p className="mt-2 text-xs text-muted">
              Details, connection, a passing test, context and authorisation.
            </p>
            <ul className="mt-4 divide-y divide-line">
              {rows.map((r) => {
                const filled = Boolean(r.value);
                const dot = !filled
                  ? 'border border-faint'
                  : r.tone === 'crit'
                    ? 'bg-crit'
                    : r.tone === 'med'
                      ? 'bg-med'
                      : r.tone === 'ok'
                        ? 'bg-ok'
                        : 'bg-accent';
                return (
                  <li key={r.label}>
                    <button
                      type="button"
                      onClick={() => onJump(r.step)}
                      className="group flex w-full items-center gap-3 py-2.5 text-left"
                    >
                      <span aria-hidden className={cn('h-2 w-2 shrink-0 rounded-full', dot)} />
                      <span
                        className={cn(
                          'w-28 shrink-0 text-sm group-hover:text-fg',
                          r.step === step ? 'text-fg' : 'text-muted',
                        )}
                      >
                        {r.label}
                      </span>
                      <span
                        className={cn(
                          'min-w-0 flex-1 truncate text-right text-sm',
                          filled ? 'font-semibold' : 'text-faint',
                          r.mono && filled && 'font-mono text-xs',
                          r.tone === 'ok' && 'text-ok',
                          r.tone === 'crit' && 'text-crit',
                          r.tone === 'med' && 'text-med',
                        )}
                        title={r.value}
                      >
                        {r.value || (r.optional ? 'optional' : 'not set')}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <div className="rounded-2xl border border-line bg-surface p-5">
          <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <Lightbulb className="h-4 w-4 text-accent" />{' '}
            {why ? 'Why we ask' : 'Tips for this step'}
          </h2>
          <ul className="mt-3 space-y-3">
            {(why ?? TIPS[step]).map((t) => (
              <li key={t} className="flex gap-2.5 text-sm leading-relaxed text-muted">
                <span aria-hidden className="mt-2 h-1 w-1 shrink-0 rounded-full bg-accent" />
                {t}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </aside>
  );
}

function Summary({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-2.5 text-[15px] sm:grid-cols-[160px_minmax(0,1fr)]">
      {rows.map(([k, v]) => (
        <Fragment key={k}>
          <dt className="text-muted">{k}</dt>
          <dd className="min-w-0 font-medium">{v}</dd>
        </Fragment>
      ))}
    </dl>
  );
}

function TestWarning({ state }: { state: 'failed' | 'untested' }) {
  return (
    <div className="flex items-start gap-2 rounded-md border border-med/40 bg-med/10 px-3 py-2 text-xs text-med">
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span>
        {state === 'failed'
          ? 'The last connection test failed. You can still continue, but campaigns cannot launch until a test passes.'
          : 'The connection has not been tested with these settings. You can continue; it is tested again when the project is created, and campaigns launch only after a pass.'}
      </span>
    </div>
  );
}

function NextSteps({ authLater }: { authLater: boolean }) {
  const steps = [
    ['Create', 'The project is saved and the connection is tested once more.'],
    [
      'Plan attacks',
      'In the Builder: choose families (A1 prompt injection, A3 data extraction), attack sources, limits and budget.',
    ],
    [
      'Launch and watch',
      'Attacks run live against the chatbot; every attack that works lands in Findings.',
    ],
  ] as const;
  return (
    <div>
      <ol className="space-y-3 text-[15px]">
        {steps.map(([title, text], i) => (
          <li key={title} className="flex gap-3">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-line font-mono text-[11px] text-muted">
              {i + 1}
            </span>
            <span>
              <span className="font-semibold">{title}.</span>{' '}
              <span className="text-muted">{text}</span>
            </span>
          </li>
        ))}
      </ol>
      {authLater && (
        <p className="mt-3 text-xs text-med">
          No authorisation recorded yet: record it on Project Setup before launching.
        </p>
      )}
    </div>
  );
}

/** Only Red team admins create projects; everyone else is told why and where to go. */
export default function NewProjectPage() {
  const { data: me } = useMe();
  if (!me) return null;
  if (!canCreateProjects(me.role))
    return (
      <div className="min-h-screen">
        <Topbar />
        <main className="mx-auto max-w-xl px-4 pt-16">
          <Empty icon={<Lock className="h-6 w-6" />} title="You can't create projects">
            {CREATE_PROJECT_LOCK[me.role]}{' '}
            <Link href="/home" className="text-accent hover:underline">
              Back to Home
            </Link>
          </Empty>
        </main>
      </div>
    );
  return <NewProjectForm />;
}
