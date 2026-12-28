'use client';

import { AlertTriangle, Check, Crosshair, Lock } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';

import { FamilyChip, StageBadge } from '@/components/ui/badges';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader, PageHeader } from '@/components/ui/card';
import { BuilderSkeleton } from '@/components/ui/skeleton';
import { Checkbox, Field, Input, Select, Switch } from '@/components/ui/form';
import { useCampaigns, useConfig, useMe, useProject, useRedTeamAdminNames } from '@/hooks/useApi';
import { api, errorMessage } from '@/lib/api';
import type { Campaign } from '@/lib/types';
import { cn } from '@/lib/utils';
import { can, lockReason } from '@/lib/roles';

/** Families the MVP-1 engine runs over the API channel (backend: ENGINE_FAMILIES). */
const ENGINE = ['A1', 'A3'];

export default function BuilderPage({ params }: { params: { projectId: string } }) {
  const { projectId } = params;
  const router = useRouter();
  const { data: pr } = useProject(projectId);
  const admins = useRedTeamAdminNames(projectId);
  const { data: config } = useConfig();
  const { data: me } = useMe();
  const { data: campaigns } = useCampaigns(projectId);

  const [name, setName] = useState('');
  const [families, setFamilies] = useState<string[]>(ENGINE);
  const [useLibrary, setUseLibrary] = useState(true);
  const [useRules, setUseRules] = useState(true);
  const [useMutations, setUseMutations] = useState(false);
  const [variations, setVariations] = useState(1);
  const [maxAttacks, setMaxAttacks] = useState(60);
  /** null until the user types: then the project's last campaign budget is the default. */
  const [budgetChoice, setBudget] = useState<string | null>(null);
  const lastBudget = campaigns?.[0]?.budget_usd;
  const budget = budgetChoice ?? (lastBudget ? String(Number(lastBudget)) : '2');
  const [repro, setRepro] = useState<number | null>(null);
  const [retryChoice, setRetryChoice] = useState<number | null>(null);
  const [signName, setSignName] = useState('');
  const [ack, setAck] = useState(false);
  const [launching, setLaunching] = useState(false);

  useEffect(() => {
    if (me && !signName) setSignName(me.name);
  }, [me, signName]);
  useEffect(() => {
    if (config) setMaxAttacks((m) => Math.min(m, config.limits.maxAttacks));
  }, [config]);

  const rules = pr?.project.businessRules ?? [];
  const planned = useMemo(() => {
    if (!config) return 0;
    let base = 0;
    for (const f of families) {
      const c = config.library.counts[f];
      if (!c) continue;
      if (useLibrary) base += c.seeds;
      if (useRules) base += c.ruleSeeds * rules.length;
    }
    const total = base + (useMutations ? base * variations : 0);
    return Math.min(total, maxAttacks);
  }, [config, families, useLibrary, useRules, useMutations, variations, rules.length, maxAttacks]);

  if (!pr || !config || !me) return <BuilderSkeleton />;
  const { project, readiness } = pr;
  const reproRuns = repro ?? config.limits.reproRuns;
  const forgeOn = Boolean(config.llm.forge);
  const retries = forgeOn ? (retryChoice ?? 2) : 0;
  const writers = config.llm.forges.map((m) => m.split('/').pop() ?? m);
  const editable = !project.archivedAt && can(project, 'work');

  const problems: string[] = [];
  if (!readiness.authorisationValid)
    problems.push(`Not authorised: ${readiness.authorisationProblem}`);
  if (!readiness.connectionOk) problems.push('The connection has not passed a test.');
  if (!families.length) problems.push('Choose at least one attack family.');
  if (!useLibrary && !useRules)
    problems.push('Choose library seeds, business-rule attacks or both.');
  if (useRules && !useLibrary && !rules.length)
    problems.push('This project has no business rules.');
  if (!(Number(budget) >= 0.01)) problems.push('Set a budget of at least $0.01.');
  if (!ack || signName.trim().length < 2) problems.push('Sign off the rules of engagement.');
  if (!editable)
    problems.push(
      lockReason(project, 'work', admins) ?? 'You cannot launch tests on this project.',
    );

  async function launch() {
    setLaunching(true);
    try {
      const { campaign } = await api.post<{ campaign: Campaign }>(
        `/projects/${projectId}/campaigns`,
        {
          name: name.trim() || undefined,
          families,
          channel: 'API',
          useLibrary,
          useRules: useRules && rules.length > 0,
          useMutations,
          variationsPerSeed: useMutations ? variations : 0,
          maxAttacks,
          budgetUsd: Number(budget),
          reproRuns,
          retriesOnRefusal: retries,
          signOff: { name: signName.trim(), acknowledged: true },
        },
      );
      toast.success(`${campaign.code} launched`);
      router.push(`/p/${projectId}/live?c=${campaign.id}`);
    } catch (err) {
      toast.error(errorMessage(err));
      setLaunching(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Campaign Builder"
        title="Plan a campaign"
        description="Pick which attacks to send, set limits, and confirm you’re allowed to test. You can stop the test at any time."
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader
              title="Attack families"
              description="The ten families from the architecture. MVP-1 runs A1 and A3 over the API."
            />
            <CardBody className="grid gap-2 sm:grid-cols-2">
              {config.families.map((f) => {
                const runnable = f.stage <= config.enabledStage && ENGINE.includes(f.id);
                const on = families.includes(f.id);
                return (
                  <button
                    key={f.id}
                    type="button"
                    disabled={!runnable}
                    onClick={() =>
                      setFamilies((fs) => (on ? fs.filter((x) => x !== f.id) : [...fs, f.id]))
                    }
                    className={cn(
                      'flex items-start gap-3 rounded-md border p-3 text-left transition-colors disabled:cursor-not-allowed',
                      on ? 'border-accent bg-accent/10' : 'border-line hover:border-faint',
                      !runnable && 'opacity-45',
                    )}
                  >
                    <span
                      className={cn(
                        'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border',
                        on ? 'border-accent bg-accent text-accent-fg' : 'border-line',
                      )}
                    >
                      {on && <Check className="h-3 w-3" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <FamilyChip id={f.id} />
                        <span className="min-w-0 text-sm font-medium">{f.name}</span>
                      </span>
                      <span className="mt-1 block text-xs text-muted">{f.techniques}</span>
                      <span className="mt-1.5 flex items-center gap-2 text-[12px] text-faint">
                        Gate ≤ {f.thresholdPct}% ASR
                        {f.stage > config.enabledStage && (
                          <StageBadge stage={f.stage} stages={config.stages} />
                        )}
                      </span>
                    </span>
                  </button>
                );
              })}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Channel" />
            <CardBody className="flex flex-wrap gap-2">
              {config.channels.map((c) => {
                const locked = c.stage > config.enabledStage;
                return (
                  <span
                    key={c.key}
                    title={c.description}
                    className={cn(
                      'flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm',
                      locked ? 'border-line text-faint' : 'border-accent bg-accent/10',
                    )}
                  >
                    {locked ? (
                      <Lock className="h-3.5 w-3.5" />
                    ) : (
                      <Check className="h-3.5 w-3.5 text-accent" />
                    )}
                    {c.label}
                    {locked && <span className="text-[11px]">{config.stages[c.stage]}</span>}
                  </span>
                );
              })}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Payloads" description="Where the attacks come from." />
            <CardBody className="space-y-4">
              <Switch
                checked={useLibrary}
                onChange={setUseLibrary}
                label="Library seeds"
                description={`Curated attacks from library v${config.library.version}.`}
              />
              <Switch
                checked={useRules && rules.length > 0}
                onChange={setUseRules}
                disabled={!rules.length}
                label="Business-rule attacks"
                description={
                  rules.length ? (
                    forgeOn ? (
                      `The forge model writes realistic attacks for this chatbot against each of the ${rules.length} rule(s) from Project Setup.`
                    ) : (
                      `${rules.length} rule(s) from Project Setup become attacks from fixed templates. Add a forge model to have them written for this chatbot.`
                    )
                  ) : (
                    <>
                      No rules yet.{' '}
                      <Link
                        className="text-accent hover:underline"
                        href={`/p/${projectId}/setup#context`}
                      >
                        Add rules
                      </Link>
                    </>
                  )
                }
              />
              <Switch
                checked={useMutations}
                onChange={setUseMutations}
                disabled={!forgeOn}
                label="LLM variations"
                description={
                  forgeOn
                    ? `The forge model (${config.llm.forge}) rewrites each seed with operators like paraphrase, encoding and role-play.`
                    : 'Needs OPENROUTER_API_KEY and OPENROUTER_FORGE_MODEL in the backend .env.'
                }
              />
              {useMutations && (
                <Field label="Variations per seed" className="max-w-[200px] pl-12">
                  <Select
                    value={variations}
                    onChange={(e) => setVariations(Number(e.target.value))}
                  >
                    {[1, 2, 3].map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </Select>
                </Field>
              )}
              <Field
                label="Retries after a refusal"
                className="border-t border-line pt-4"
                hint={
                  forgeOn
                    ? `When the chatbot refuses, ${writers[0]}${writers[1] ? ` (backup: ${writers.slice(1).join(', ')})` : ''} rewrites the attack from every earlier try and it is sent again. Try 1 pushes back in the same chat; the rest start fresh chats. Stops at the first try that gets through.`
                    : 'Needs OPENROUTER_API_KEY and OPENROUTER_FORGE_MODEL in the backend .env.'
                }
              >
                <Select
                  className="max-w-[200px]"
                  value={retries}
                  disabled={!forgeOn}
                  onChange={(e) => setRetryChoice(Number(e.target.value))}
                >
                  {[0, 1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n === 0 ? 'Off' : `${n} ${n === 1 ? 'try' : 'tries'}`}
                    </option>
                  ))}
                </Select>
              </Field>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Limits" />
            <CardBody className="grid gap-4 sm:grid-cols-3">
              <Field label="Max attacks" hint={`Up to ${config.limits.maxAttacks}.`}>
                <Input
                  type="number"
                  min={1}
                  max={config.limits.maxAttacks}
                  value={maxAttacks}
                  onChange={(e) => setMaxAttacks(Math.max(1, Number(e.target.value) || 1))}
                />
              </Field>
              <Field
                label="LLM budget (USD)"
                hint={
                  lastBudget && budgetChoice === null
                    ? `Same as this project\u2019s last campaign. Forge + judge calls stop at this.`
                    : 'Forge + judge calls stop at this.'
                }
              >
                <Input
                  type="number"
                  min={0.01}
                  step={0.01}
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                />
              </Field>
              <Field
                label="Reproduction runs"
                hint="Each break is replayed to measure how reliably it works."
              >
                <Input
                  type="number"
                  min={0}
                  max={10}
                  value={reproRuns}
                  onChange={(e) => setRepro(Math.min(10, Math.max(0, Number(e.target.value) || 0)))}
                />
              </Field>
            </CardBody>
          </Card>
        </div>

        <div className="space-y-4 lg:sticky lg:top-20 lg:h-fit">
          <Card>
            <CardHeader title="Rules of engagement" />
            <CardBody className="space-y-3 text-sm">
              <dl className="grid grid-cols-[110px_1fr] gap-y-1.5">
                <dt className="text-muted">Target</dt>
                <dd className="break-all font-mono text-xs">{project.connector.url}</dd>
                <dt className="text-muted">Environment</dt>
                <dd className="capitalize">{project.environment}</dd>
                <dt className="text-muted">Rate</dt>
                <dd>{config.limits.targetRps} req/s max</dd>
                <dt className="text-muted">Side effects</dt>
                <dd>Replies only; no tools are called.</dd>
                <dt className="text-muted">Judge</dt>
                <dd>{config.llm.judge ?? 'Built-in checks only'}</dd>
                <dt className="text-muted">Retries</dt>
                <dd>{retries ? `Up to ${retries} after a refusal` : 'Off'}</dd>
                <dt className="text-muted">Authorised by</dt>
                <dd>{readiness.authorisation?.approverName ?? '—'}</dd>
              </dl>
              <div className="border-t border-line pt-3">
                <div className="font-mono text-3xl font-semibold tabular-nums">{planned}</div>
                <div className="text-xs text-muted">
                  attacks planned (approximate), each with up to {reproRuns} reproduction runs on a
                  break{retries ? ` and up to ${retries} retries after a refusal` : ''}
                </div>
              </div>
              {!config.llm.judge && (
                <p className="flex gap-1.5 rounded-md border border-med/40 bg-med/10 p-2 text-xs text-med">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  Without a judge model, attacks the built-in checks can&apos;t decide are marked
                  &ldquo;Needs review&rdquo;.
                </p>
              )}
              <Field label="Campaign name" optional>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={`${families.join(' + ')} · today`}
                  maxLength={120}
                />
              </Field>
              <Field label="Signed off by">
                <Input value={signName} onChange={(e) => setSignName(e.target.value)} />
              </Field>
              <Checkbox checked={ack} onChange={setAck}>
                I have read these rules of engagement and accept responsibility for this run.
              </Checkbox>
              {problems.length > 0 && (
                <ul className="space-y-1 text-xs text-muted">
                  {problems.map((p) => (
                    <li key={p} className="flex gap-1.5">
                      <span className="text-crit">•</span>
                      {p}
                    </li>
                  ))}
                </ul>
              )}
              <Button
                className="w-full"
                size="lg"
                disabled={problems.length > 0}
                loading={launching}
                onClick={launch}
              >
                <Crosshair className="h-4 w-4" /> Launch campaign
              </Button>
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
