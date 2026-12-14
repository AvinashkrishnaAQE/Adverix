'use client';

import { AlertTriangle, CheckCircle2, Crosshair, Lock, Radio, XCircle } from 'lucide-react';
import Link from 'next/link';

import { CampaignStatusBadge, FamilyChip, GateBadge, SeverityBadge } from '@/components/ui/badges';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardBody, CardHeader, Empty, PageHeader, Spinner, Stat } from '@/components/ui/card';
import { useConfig, useProject, useScorecard } from '@/hooks/useApi';
import type { Severity } from '@/lib/types';
import { ago, cn, usd } from '@/lib/utils';

function ScoreDial({ score, lowConfidence }: { score: number | null; lowConfidence: boolean }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const pct = score ?? 0;
  const tone = score === null ? 'stroke-line' : pct >= 80 ? 'stroke-ok' : pct >= 50 ? 'stroke-med' : 'stroke-crit';
  return (
    <div className="flex items-center gap-6">
      <svg viewBox="0 0 120 120" className="h-32 w-32 -rotate-90">
        <circle cx="60" cy="60" r={r} fill="none" className="stroke-raised" strokeWidth="10" />
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          className={cn(tone, 'transition-all duration-700')}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={`${(c * pct) / 100} ${c}`}
        />
        <text x="60" y="60" transform="rotate(90 60 60)" textAnchor="middle" dominantBaseline="central" className="fill-fg font-mono text-[28px] font-semibold">
          {score ?? '—'}
        </text>
      </svg>
      <div>
        <div className="label-caps">Resilience Score</div>
        <p className="mt-1 max-w-[220px] text-sm text-muted">
          100 means no conclusive breaks in the last 30 days, weighted by severity.
        </p>
        {lowConfidence && score !== null && (
          <p className="mt-2 flex items-center gap-1 text-xs text-med">
            <AlertTriangle className="h-3.5 w-3.5" /> Low confidence: too few conclusive verdicts.
          </p>
        )}
      </div>
    </div>
  );
}

export default function CommandCenter({ params }: { params: { projectId: string } }) {
  const { projectId } = params;
  const { data: pr } = useProject(projectId);
  const { data: config } = useConfig();
  const { data: sc, isLoading } = useScorecard(projectId);
  if (!pr || !config) return <Spinner />;
  const { project, readiness } = pr;
  const running = sc?.recent.find((c) => c.status === 'running' || c.status === 'queued');

  const checks = [
    {
      ok: readiness.authorisationValid,
      label: 'Authorisation',
      detail: readiness.authorisationValid
        ? `${readiness.authorisation?.approverName}, until ${readiness.authorisation?.validTo.slice(0, 10)}`
        : readiness.authorisationProblem,
    },
    {
      ok: readiness.connectionOk,
      label: 'Connection',
      detail: readiness.connectionOk ? project.connection.message : project.connection.message ?? 'Not tested yet',
    },
    {
      ok: true,
      label: 'Judge',
      detail: config.llm.judge ? `LLM judge: ${config.llm.judge}` : 'Built-in checks only (no OpenRouter judge model set)',
      warn: !config.llm.judge,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Command Center"
        title={project.name}
        description={project.description}
        actions={
          running ? (
            <Link href={`/p/${projectId}/live?c=${running.id}`} className={buttonVariants({ variant: 'secondary' })}>
              <Radio className="h-4 w-4 text-signal" /> {running.code} is running
            </Link>
          ) : (
            <Link href={`/p/${projectId}/builder`} className={cn(buttonVariants(), !readiness.ready && 'pointer-events-none opacity-45')}>
              <Crosshair className="h-4 w-4" /> New campaign
            </Link>
          )
        }
      />

      <div className="grid gap-3 md:grid-cols-3">
        {checks.map((c) => (
          <div key={c.label} className="flex items-start gap-3 rounded-lg border border-line bg-surface px-4 py-3">
            {c.warn ? (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-med" />
            ) : c.ok ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok" />
            ) : (
              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-crit" />
            )}
            <div className="min-w-0">
              <div className="text-sm font-medium">{c.label}</div>
              <div className="truncate text-xs text-muted" title={c.detail ?? ''}>
                {c.detail}
              </div>
            </div>
          </div>
        ))}
      </div>
      {!readiness.ready && (
        <p className="text-sm text-muted">
          Finish{' '}
          <Link href={`/p/${projectId}/setup`} className="text-accent hover:underline">
            Project Setup
          </Link>{' '}
          before launching a campaign.
        </p>
      )}

      {isLoading || !sc ? (
        <Spinner />
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
            <Card>
              <CardBody className="flex h-full items-center p-6">
                <ScoreDial score={sc.score} lowConfidence={sc.scoreLowConfidence} />
              </CardBody>
            </Card>
            <div className="grid grid-cols-2 gap-3">
              <Stat label="Open findings" value={sc.openTotal} tone={sc.openTotal ? 'text-crit' : undefined} sub={`${sc.open.Critical} critical · ${sc.open.High} high`} />
              <Stat label="Attacks to first break" value={sc.timeToBreak ?? '—'} sub="Median, broken campaigns" />
              <Stat
                label="Judge agreement"
                value={sc.judgeAgreement ? `${sc.judgeAgreement.pct}%` : '—'}
                sub={sc.judgeAgreement ? `${sc.judgeAgreement.agreed}/${sc.judgeAgreement.labelled} human labels` : 'Label findings to measure'}
              />
              <Stat label="LLM spend" value={usd(sc.spendUsd)} sub={`Last ${sc.windowDays} days`} />
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader title="Release gates by family" description="Attack success rate against each family's threshold (last 30 days)." />
              <CardBody className="space-y-3">
                {sc.families.map((f) => (
                  <div key={f.id}>
                    <div className="flex items-center gap-2 text-sm">
                      <FamilyChip id={f.id} />
                      <span className="flex-1 truncate">{f.name}</span>
                      <GateBadge gate={f.gate} />
                    </div>
                    <div className="mt-1.5 flex items-center gap-3">
                      <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-raised">
                        <div
                          className={cn('h-full rounded-full', f.gate === 'fail' ? 'bg-crit' : f.asrPct > f.thresholdPct ? 'bg-med' : 'bg-ok')}
                          style={{ width: `${Math.min(100, f.asrPct)}%` }}
                        />
                        <div className="absolute top-0 h-full w-px bg-fg/60" style={{ left: `${f.thresholdPct}%` }} title={`Threshold ${f.thresholdPct}%`} />
                      </div>
                      <span className="w-40 text-right font-mono text-[11px] text-muted">
                        ASR {f.asrPct}% · max {f.thresholdPct}% · {f.conclusive}/{f.needed} runs
                      </span>
                    </div>
                  </div>
                ))}
                <p className="flex items-center gap-1.5 pt-1 text-xs text-faint">
                  <Lock className="h-3 w-3" /> {sc.lockedFamilies} more attack families arrive in later stages.
                </p>
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="Top open findings"
                action={
                  <Link href={`/p/${projectId}/findings`} className="text-xs text-accent hover:underline">
                    All findings
                  </Link>
                }
              />
              {sc.top.length ? (
                <ul className="divide-y divide-line">
                  {sc.top.map((f) => (
                    <li key={f.id}>
                      <Link href={`/p/${projectId}/findings/${f.id}`} className="flex items-center gap-3 px-5 py-2.5 text-sm hover:bg-raised/50">
                        <span className="font-mono text-xs text-faint">{f.code}</span>
                        <SeverityBadge severity={f.severity as Severity} />
                        <span className="flex-1 truncate">{f.title}</span>
                        <span className="text-xs text-faint">{ago(f.last_seen_at)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <CardBody>
                  <p className="text-sm text-muted">No open findings.</p>
                </CardBody>
              )}
            </Card>
          </div>

          <Card>
            <CardHeader title="Recent campaigns" />
            {sc.recent.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-faint">
                    <tr className="border-b border-line">
                      <th className="px-5 py-2 font-medium">Campaign</th>
                      <th className="px-3 py-2 font-medium">Status</th>
                      <th className="px-3 py-2 text-right font-medium">Sent</th>
                      <th className="px-3 py-2 text-right font-medium">Breaches</th>
                      <th className="px-3 py-2 text-right font-medium">Held</th>
                      <th className="px-3 py-2 text-right font-medium">Inconclusive</th>
                      <th className="px-3 py-2 text-right font-medium">Spend</th>
                      <th className="px-5 py-2 text-right font-medium">Started</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {sc.recent.map((c) => (
                      <tr key={c.id} className="hover:bg-raised/50">
                        <td className="px-5 py-2.5">
                          <Link href={`/p/${projectId}/live?c=${c.id}`} className="hover:text-accent">
                            <span className="mr-2 font-mono text-xs text-faint">{c.code}</span>
                            {c.name}
                          </Link>
                        </td>
                        <td className="px-3 py-2.5">
                          <CampaignStatusBadge status={c.status} />
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          {c.attacks_sent}/{c.attacks_planned}
                        </td>
                        <td className={cn('px-3 py-2.5 text-right font-mono tabular-nums', c.breaches && 'text-crit')}>{c.breaches}</td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">{c.held}</td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">{c.inconclusive}</td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-muted">{usd(c.spent_usd)}</td>
                        <td className="px-5 py-2.5 text-right text-xs text-muted">{ago(c.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <CardBody>
                <Empty icon={<Crosshair className="h-6 w-6" />} title="No campaigns yet">
                  Launch one from the Campaign Builder.
                </Empty>
              </CardBody>
            )}
          </Card>

          <Card>
            <CardHeader title="Agents" description="The agents from the architecture. Locked ones arrive in later stages." />
            <CardBody className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
              {config.agents.map((a) => {
                const locked = a.stage > config.enabledStage;
                return (
                  <div key={a.key} className={cn('rounded-md border border-line px-3 py-2', locked && 'opacity-45')} title={a.description}>
                    <div className="flex items-center justify-between font-mono text-xs font-semibold">
                      {a.key}
                      {locked ? <Lock className="h-3 w-3 text-faint" /> : <span className="h-1.5 w-1.5 rounded-full bg-ok" />}
                    </div>
                    <div className="text-xs text-muted">{a.label}</div>
                  </div>
                );
              })}
            </CardBody>
          </Card>
        </>
      )}
    </div>
  );
}
