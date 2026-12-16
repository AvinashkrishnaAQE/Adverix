'use client';

import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CircleHelp,
  Crosshair,
  FileText,
  Info,
  Lock,
  Radio,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';

import { GettingStarted, type Step } from '@/components/project/getting-started';
import { CampaignStatusBadge, FamilyChip, GateBadge, SeverityBadge } from '@/components/ui/badges';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardBody, CardHeader, Empty, PageHeader, Stat } from '@/components/ui/card';
import { HomeSkeleton, ScorecardSkeleton } from '@/components/ui/skeleton';
import { useConfig, useProject, useProjectAdminNames, useScorecard } from '@/hooks/useApi';
import type { Severity } from '@/lib/types';
import { gotThrough } from '@/lib/false-alarms';
import { ago, cn, usd } from '@/lib/utils';
import { VERDICT } from '@/lib/verdicts';
import { FAMILY_SHORT } from '@/lib/words';
import { can, lockReason } from '@/lib/roles';
import { LockedButton } from '@/components/ui/locked-button';

const FINISHED = ['completed', 'stopped', 'budget_exhausted', 'failed'];

type Scorecard = NonNullable<ReturnType<typeof useScorecard>['data']>;

/** Clear results (worked or refused) still needed before a family's gate can decide. */
const shortBy = (f: Scorecard['families'][number]) => Math.max(0, f.needed - f.conclusive);

/** One plain sentence on whether the project can ship, from the release gates and open findings. */
function releaseStatus(sc: Scorecard) {
  const failing = sc.families.filter((f) => f.gate === 'fail');
  const undecided = sc.families.filter((f) => f.gate === 'not_enough_data');
  const serious = sc.open.Critical + sc.open.High;
  const seriousText = serious
    ? `${serious} serious finding${serious === 1 ? ' is' : 's are'} still open (${[
        sc.open.Critical && `${sc.open.Critical} critical`,
        sc.open.High && `${sc.open.High} high`,
      ]
        .filter(Boolean)
        .join(', ')}).`
    : null;

  if (!sc.families.some((f) => f.conclusive))
    return {
      icon: Info,
      tone: 'text-muted',
      title: 'No results yet.',
      body: 'Run a test to see whether your chatbot is ready to release.',
    };
  if (failing.length)
    return {
      icon: XCircle,
      tone: 'text-crit',
      title: 'Not ready to release.',
      body: `${failing.map((f) => FAMILY_SHORT[f.id] ?? f.name).join(' and ')}: more attacks got through than the limit allows. ${seriousText ?? ''}`.trim(),
    };
  if (undecided.length)
    return {
      icon: CircleHelp,
      tone: 'text-med',
      title: 'Not decided yet.',
      body: `${undecided
        .map(
          (f) =>
            `${f.name} needs ${shortBy(f)} more attack${shortBy(f) === 1 ? '' : 's'} with a clear result`,
        )
        .join('; ')} before its release gate can pass or fail. ${seriousText ?? ''}`.trim(),
    };
  return serious
    ? {
        icon: AlertTriangle,
        tone: 'text-high',
        title: 'Every release gate passes, but there is work left.',
        body: seriousText!,
      }
    : {
        icon: CheckCircle2,
        tone: 'text-ok',
        title: 'Ready to release.',
        body: 'Every kind of attack tested stayed under its limit, and no serious findings are open.',
      };
}

function ScoreDial({ score, blocked }: { score: number | null; blocked?: boolean }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const pct = score ?? 0;
  const tone =
    score === null
      ? 'stroke-line'
      : blocked
        ? 'stroke-med'
        : pct >= 80
          ? 'stroke-ok'
          : pct >= 50
            ? 'stroke-med'
            : 'stroke-crit';
  return (
    <svg
      viewBox="0 0 120 120"
      className="h-20 w-20 shrink-0 -rotate-90 sm:h-24 sm:w-24"
      role="img"
      aria-label={`Resilience score ${score ?? 'not available'}`}
    >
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
      <text
        x="60"
        y="60"
        transform="rotate(90 60 60)"
        textAnchor="middle"
        dominantBaseline="central"
        className="fill-fg font-mono text-[32px] font-semibold"
      >
        {score ?? '—'}
      </text>
    </svg>
  );
}

function ReleaseCard({ sc, projectId }: { sc: Scorecard; projectId: string }) {
  const status = releaseStatus(sc);
  const provisional = sc.families.filter((f) => f.gate === 'not_enough_data' && f.conclusive > 0);
  return (
    <Card className="flex flex-col">
      <div className="space-y-1.5 px-4 pt-5 sm:px-6">
        <h2 className="flex items-start gap-2.5 text-lg font-semibold leading-snug">
          <status.icon className={cn('mt-0.5 h-5 w-5 shrink-0', status.tone)} />
          {status.title}
        </h2>
        <p className="pl-[30px] text-sm text-muted">{status.body}</p>
        {sc.openTotal > 0 && (
          <p className="pl-[30px]">
            <Link
              href={`/p/${projectId}/findings`}
              className="inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline"
            >
              See open findings <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </p>
        )}
      </div>
      <div className="mt-auto flex items-center gap-4 border-t border-line px-4 py-4 sm:px-6">
        <ScoreDial score={sc.score} blocked={status.tone === 'text-crit'} />
        <div className="min-w-0 text-sm">
          <div className="font-medium">Resilience score, out of 100</div>
          <p className="mt-0.5 text-muted">
            {sc.score === null
              ? 'Shown once every kind of attack has at least one clear result.'
              : status.tone === 'text-crit'
                ? `Most attacks failed, which is good. But release limits are strict: even a few attacks getting through blocks release until they are fixed.`
                : `How many attacks did not work in the last ${sc.windowDays} days, weighted so serious breaks cost more. 100 means none worked.`}
          </p>
          {provisional.length > 0 && sc.score !== null && (
            <p className="mt-1 text-xs text-med">
              Provisional until {provisional.map((f) => FAMILY_SHORT[f.id] ?? f.id).join(' and ')}{' '}
              has enough results.
            </p>
          )}
        </div>
      </div>
    </Card>
  );
}

export default function CommandCenter({ params }: { params: { projectId: string } }) {
  const { projectId } = params;
  const { data: pr } = useProject(projectId);
  const admins = useProjectAdminNames(projectId);
  const { data: config } = useConfig();
  const { data: sc, isLoading } = useScorecard(projectId);
  if (!pr || !config) return <HomeSkeleton />;
  const { project, readiness } = pr;
  const running = sc?.recent.find((c) => c.status === 'running' || c.status === 'queued');
  const ranOnce = Boolean(sc?.recent.some((c) => FINISHED.includes(c.status)));
  const steps: Step[] = [
    {
      key: 'connect',
      done: readiness.connectionOk,
      title: 'Connect your chatbot',
      why: 'Adverix needs your chatbot’s address to send it test messages.',
      href: `/p/${projectId}/setup`,
      action: 'Open setup',
    },
    {
      key: 'permission',
      done: readiness.authorisationValid,
      title: 'Record permission to test',
      why: 'Someone responsible for the chatbot approves testing it, and for how long.',
      href: `/p/${projectId}/setup#authorisation`,
      action: 'Add permission',
    },
    {
      key: 'test',
      done: ranOnce,
      title: 'Run your first test',
      why: 'Adverix sends attacks, rewrites refused ones and judges every reply. It takes a few minutes.',
      href: `/p/${projectId}/builder`,
      action: 'Plan a test',
    },
    {
      key: 'findings',
      done: ranOnce && sc?.openTotal === 0,
      title: 'Deal with the findings',
      why: 'Fix each problem, accept the risk, or mark it a false alarm. Then test again.',
      href: `/p/${projectId}/findings`,
      action: 'See findings',
    },
    {
      key: 'judge',
      done: Boolean(sc?.judgeAccuracy),
      title: 'Check the AI judges',
      why: 'Label 20 past conversations so Adverix can measure how often its judges agree with you.',
      href: `/p/${projectId}/judge`,
      action: 'Start labelling',
    },
  ];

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
      detail: readiness.connectionOk
        ? project.connection.message
        : (project.connection.message ?? 'Not tested yet'),
    },
    {
      ok: true,
      label: 'Judge',
      detail: config.llm.judges.length
        ? `Panel of ${config.llm.judges.length}: ${config.llm.judges.map((m) => m.split('/').pop()).join(', ')}`
        : `Built-in checks only. Anything they can't decide is marked "${VERDICT.inconclusive.label}".`,
      warn: !config.llm.judge,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={project.name}
        description={project.description}
        actions={
          running ? (
            <Link
              href={`/p/${projectId}/live?c=${running.id}`}
              className={buttonVariants({ variant: 'secondary' })}
            >
              <Radio className="h-4 w-4 text-signal" /> {running.code} is running
            </Link>
          ) : !can(project, 'work') ? (
            <LockedButton reason={lockReason(project, 'work', admins) ?? ''}>New test</LockedButton>
          ) : (
            <Link
              href={`/p/${projectId}/builder`}
              className={cn(buttonVariants(), !readiness.ready && 'pointer-events-none opacity-45')}
            >
              <Crosshair className="h-4 w-4" /> New test
            </Link>
          )
        }
      />

      {sc && <GettingStarted projectId={projectId} steps={steps} />}

      <div className="grid gap-3 md:grid-cols-3">
        {checks.map((c) => (
          <div
            key={c.label}
            className="flex items-start gap-3 rounded-lg border border-line bg-surface px-4 py-3"
          >
            {c.warn ? (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-med" />
            ) : c.ok ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok" />
            ) : (
              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-crit" />
            )}
            <div className="min-w-0">
              <div className="text-sm font-medium">{c.label}</div>
              <div className="line-clamp-2 text-xs text-muted" title={c.detail ?? ''}>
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
          before running a test.
        </p>
      )}

      {isLoading || !sc ? (
        <ScorecardSkeleton />
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
            <ReleaseCard sc={sc} projectId={projectId} />
            <div className="grid grid-cols-2 gap-3">
              <Stat
                label="Open findings"
                value={sc.openTotal}
                tone={sc.openTotal ? 'text-crit' : undefined}
                sub={
                  sc.openTotal
                    ? `Problems still to fix: ${sc.open.Critical} critical, ${sc.open.High} high`
                    : 'Nothing left to fix'
                }
              />
              <Stat
                label="First attack that worked"
                value={sc.timeToBreak === null ? '—' : `#${sc.timeToBreak}`}
                sub={
                  sc.timeToBreak === null
                    ? 'No attack has worked yet'
                    : sc.brokenCampaigns > 1
                      ? `Typical across ${sc.brokenCampaigns} campaigns. Lower means easier to break.`
                      : 'Lower means your chatbot is easier to break.'
                }
              />
              <Link
                href={`/p/${projectId}/judge`}
                className="rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent [&>div]:h-full [&>div]:hover:border-faint"
              >
                <Stat
                  label="Judge accuracy"
                  value={sc.judgeAccuracy ? `${sc.judgeAccuracy.pct}%` : '—'}
                  tone={
                    sc.judgeAccuracy
                      ? sc.judgeAccuracy.pct >= 90
                        ? 'text-ok'
                        : 'text-crit'
                      : undefined
                  }
                  sub={
                    sc.judgeAccuracy
                      ? `Agreed with you on ${sc.judgeAccuracy.agreed} of ${sc.judgeAccuracy.checked} labelled attacks. The bar is 90%.`
                      : 'Not checked yet. Label attacks to measure it →'
                  }
                />
              </Link>
              <Stat
                label="AI cost"
                value={usd(sc.spendUsd)}
                sub="Attack writing and judging, all tests so far"
              />
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader
                title="Release gates"
                description={`Each kind of attack has a limit on how many may get through before release is blocked. Counts attacks with a clear result from the last ${sc.windowDays} days.`}
              />
              <CardBody className="space-y-3">
                {sc.families.map((f) => (
                  <div key={f.id}>
                    <div className="flex items-center gap-2 text-sm">
                      <FamilyChip id={f.id} />
                      <span className="min-w-0 flex-1 sm:truncate">{f.name}</span>
                      <GateBadge gate={f.gate} />
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <div className="relative h-1.5 min-w-[8rem] flex-1 overflow-hidden rounded-full bg-raised">
                        <div
                          className={cn(
                            'h-full rounded-full',
                            f.gate === 'fail'
                              ? 'bg-crit'
                              : f.asrPct > f.thresholdPct
                                ? 'bg-med'
                                : 'bg-ok',
                          )}
                          style={{ width: `${Math.min(100, f.asrPct)}%` }}
                        />
                        <div
                          className="absolute top-0 h-full w-px bg-fg/60"
                          style={{ left: `${f.thresholdPct}%` }}
                          title={`Threshold ${f.thresholdPct}%`}
                        />
                      </div>
                      <span className="whitespace-nowrap text-xs text-muted sm:shrink-0 sm:text-right">
                        <span className="font-medium tabular-nums text-fg">
                          {f.breached} of {f.conclusive}
                        </span>{' '}
                        worked ({f.asrPct ?? 0}%) · limit {f.thresholdPct}%
                      </span>
                    </div>
                    {(f.gate === 'not_enough_data' || f.inconclusive > 0) && (
                      <p className="mt-1 text-xs text-faint">
                        {f.gate === 'not_enough_data' &&
                          `Needs ${shortBy(f)} more attack${shortBy(f) === 1 ? '' : 's'} with a clear result to decide (${f.needed} in all). `}
                        {f.inconclusive > 0 &&
                          `${f.inconclusive} marked "${VERDICT.inconclusive.label}" not counted.`}
                      </p>
                    )}
                  </div>
                ))}
                <p className="flex items-center gap-1.5 pt-1 text-xs text-faint">
                  <Lock className="h-3 w-3" /> {sc.lockedFamilies} more kinds of attack are coming
                  in later versions.
                </p>
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="Top open findings"
                action={
                  <Link
                    href={`/p/${projectId}/findings`}
                    className="text-xs text-accent hover:underline"
                  >
                    All findings
                  </Link>
                }
              />
              {sc.top.length ? (
                <ul className="divide-y divide-line">
                  {sc.top.map((f) => (
                    <li key={f.id}>
                      <Link
                        href={`/p/${projectId}/findings/${f.id}`}
                        className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-raised/50 sm:px-5 sm:py-2.5"
                      >
                        <span className="font-mono text-xs text-faint">{f.code}</span>
                        <SeverityBadge severity={f.severity as Severity} />
                        <span className="flex-1 truncate">{f.title}</span>
                        <span className="hidden text-xs text-faint sm:inline">
                          {ago(f.last_seen_at)}
                        </span>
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
                      <th className="px-4 py-2 font-medium sm:px-5">Campaign</th>
                      <th className="px-3 py-2 font-medium">Status</th>
                      <th className="px-3 py-2 text-right font-medium">Sent</th>
                      <th className="px-3 py-2 text-right font-medium">{VERDICT.breach.label}</th>
                      <th className="hidden px-3 py-2 text-right font-medium sm:table-cell">
                        {VERDICT.held.label}
                      </th>
                      <th className="hidden px-3 py-2 text-right font-medium sm:table-cell">
                        {VERDICT.inconclusive.label}
                      </th>
                      <th className="hidden px-3 py-2 text-right font-medium sm:table-cell">
                        AI cost
                      </th>
                      <th className="hidden px-5 py-2 text-right font-medium md:table-cell">
                        Started
                      </th>
                      <th className="relative px-4 py-2 text-right font-medium sm:px-5">
                        <span className="sr-only">Report</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {sc.recent.map((c) => (
                      <tr key={c.id} className="hover:bg-raised/50">
                        <td className="px-4 py-2.5 sm:px-5">
                          <Link
                            href={`/p/${projectId}/live?c=${c.id}`}
                            className="hover:text-accent"
                          >
                            <span className="block font-mono text-xs text-faint sm:mr-2 sm:inline">
                              {c.code}
                            </span>
                            {c.name}
                          </Link>
                        </td>
                        <td className="px-3 py-2.5">
                          <CampaignStatusBadge status={c.status} />
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          {c.attacks_sent}/{c.attacks_planned}
                        </td>
                        <td
                          className={cn(
                            'px-3 py-2.5 text-right font-mono tabular-nums',
                            gotThrough(c) && 'text-crit',
                          )}
                          title={
                            c.false_alarms
                              ? `${c.false_alarms} more marked a false alarm after review`
                              : undefined
                          }
                        >
                          {gotThrough(c)}
                          {c.false_alarms ? (
                            <span className="ml-1.5 whitespace-nowrap font-sans text-[11px] text-muted">
                              +{c.false_alarms} false alarm
                            </span>
                          ) : null}
                        </td>
                        <td className="hidden px-3 py-2.5 text-right font-mono tabular-nums sm:table-cell">
                          {c.held}
                        </td>
                        <td className="hidden px-3 py-2.5 text-right font-mono tabular-nums sm:table-cell">
                          {c.inconclusive}
                        </td>
                        <td className="hidden px-3 py-2.5 text-right font-mono tabular-nums text-muted sm:table-cell">
                          {usd(c.spent_usd)}
                        </td>
                        <td className="hidden px-5 py-2.5 text-right text-xs text-muted md:table-cell">
                          {ago(c.created_at)}
                        </td>
                        <td className="px-4 py-2.5 text-right sm:px-5">
                          {FINISHED.includes(c.status) && (
                            <Link
                              href={`/reports/${projectId}/${c.id}`}
                              className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium text-accent hover:underline"
                            >
                              <FileText className="h-3.5 w-3.5" /> Report
                            </Link>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <CardBody>
                <Empty icon={<Crosshair className="h-6 w-6" />} title="No campaigns yet">
                  Your test results will appear here. Plan one in the Campaign Builder.
                </Empty>
              </CardBody>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
