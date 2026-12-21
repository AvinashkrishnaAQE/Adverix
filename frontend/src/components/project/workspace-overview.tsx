'use client';

import { FileText } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { CampaignStatusBadge, SeverityBadge } from '@/components/ui/badges';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { RowsSkeleton } from '@/components/ui/skeleton';
import type { useProjectOverviews } from '@/hooks/useApi';
import type { Project, Severity } from '@/lib/types';
import { gotThrough } from '@/lib/false-alarms';
import { can } from '@/lib/roles';
import { ago, cn } from '@/lib/utils';

const FINISHED = ['completed', 'stopped', 'budget_exhausted', 'failed'];

type Overview = ReturnType<typeof useProjectOverviews>[number];
const LIMIT = 6;

const SEVERITY_FILL: Record<Severity, string> = {
  Critical: 'bg-crit',
  High: 'bg-high',
  Medium: 'bg-med',
  Low: 'bg-low',
};
const SEVERITIES: Severity[] = ['Critical', 'High', 'Medium', 'Low'];
const TESTED_DAYS = 30;

function Figure({
  label,
  value,
  sub,
  tone,
  className,
  children,
}: {
  label: string;
  value: ReactNode;
  sub: ReactNode;
  tone?: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div className={cn('bg-surface px-4 py-4 sm:px-5', className)}>
      <div className="text-xs font-medium text-muted">{label}</div>
      <div className={cn('mt-1 text-2xl font-semibold tracking-tight', tone)}>{value}</div>
      {children}
      <div className="mt-1 text-xs text-faint">{sub}</div>
    </div>
  );
}

/** Totals across every active project the person is on. */
export function WorkspaceSummary({
  projects,
  overviews,
}: {
  projects: Project[];
  overviews: Overview[];
}) {
  const loading = overviews.some((o) => o.loading);
  const scores = overviews.map((o) => o.scorecard?.score).filter((v): v is number => v != null);
  const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
  const tested = projects.filter(
    (p) =>
      p.lastCampaignAt &&
      Date.now() - new Date(p.lastCampaignAt).getTime() < TESTED_DAYS * 86_400_000,
  ).length;
  const connected = projects.filter((p) => p.connection.status === 'ok').length;
  // Only suggest the connection test to someone who may run it on a disconnected project.
  const canFixConnection = projects.some((p) => p.connection.status !== 'ok' && can(p, 'work'));
  const running = overviews.filter((o) =>
    o.scorecard?.recent.some((c) => c.status === 'running' || c.status === 'queued'),
  ).length;
  const open = Object.fromEntries(
    SEVERITIES.map((sev) => [
      sev,
      overviews.reduce((n, o) => n + (o.scorecard?.open[sev] ?? 0), 0),
    ]),
  ) as Record<Severity, number>;
  const openTotal = SEVERITIES.reduce((n, sev) => n + open[sev], 0);
  const n = projects.length;
  const share = n ? tested / n : 0;
  const scoreTone =
    avg == null ? undefined : avg >= 80 ? 'text-ok' : avg >= 50 ? 'text-med' : 'text-crit';

  return (
    // 1px gaps over the line colour draw the dividers at every width; spans keep rows full.
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-6 lg:grid-cols-5">
      <Figure
        className="col-span-2 sm:col-span-2 lg:col-span-1"
        label="Average score"
        value={loading && avg == null ? '…' : (avg ?? '—')}
        tone={scoreTone}
        sub={
          scores.length
            ? `Across ${scores.length} scored ${scores.length === 1 ? 'project' : 'projects'}`
            : 'Run a test to get a score'
        }
      />
      <Figure
        className="sm:col-span-2 lg:col-span-1"
        label={`Tested in last ${TESTED_DAYS} days`}
        value={`${tested} of ${n}`}
        sub={tested === n ? 'Every project is current' : `${n - tested} waiting for a test`}
      >
        <div
          className="mt-2 h-1.5 overflow-hidden rounded-full bg-accent/15"
          role="img"
          aria-label={`${tested} of ${n} projects tested in the last ${TESTED_DAYS} days`}
        >
          <div className="h-full rounded-full bg-accent" style={{ width: `${share * 100}%` }} />
        </div>
      </Figure>
      <Figure
        className="sm:col-span-2 lg:col-span-1"
        label="Open findings"
        value={openTotal}
        tone={open.Critical ? 'text-crit' : openTotal ? 'text-high' : undefined}
        sub={
          openTotal
            ? SEVERITIES.filter((sev) => open[sev])
                .map((sev) => `${open[sev]} ${sev.toLowerCase()}`)
                .join(' · ')
            : 'Nothing waiting to be fixed'
        }
      >
        {openTotal > 0 && (
          <div
            className="mt-2 flex h-1.5 gap-0.5 overflow-hidden rounded-full"
            role="img"
            aria-label={SEVERITIES.map((sev) => `${open[sev]} ${sev}`).join(', ')}
          >
            {SEVERITIES.filter((sev) => open[sev]).map((sev) => (
              <span key={sev} className={SEVERITY_FILL[sev]} style={{ flexGrow: open[sev] }} />
            ))}
          </div>
        )}
      </Figure>
      <Figure
        className="sm:col-span-3 lg:col-span-1"
        label="Connected"
        value={`${connected} of ${n}`}
        tone={connected < n ? 'text-med' : undefined}
        sub={
          connected === n
            ? 'Every chatbot is reachable'
            : canFixConnection
              ? 'Run the connection test in Setup'
              : 'A Red team tester or Red team admin can fix this'
        }
      />
      <Figure
        className="sm:col-span-3 lg:col-span-1"
        label="Running now"
        value={running}
        tone={running ? 'text-accent' : undefined}
        sub={running ? 'Open a project to watch it live' : 'No test is running'}
      />
    </div>
  );
}

/** Latest open findings and campaigns from every project, newest first. */
export function WorkspaceActivity({
  projects,
  overviews,
}: {
  projects: Project[];
  overviews: Overview[];
}) {
  const loading = overviews.some((o) => o.loading);
  const findings = projects
    .flatMap((project, i) => (overviews[i]?.findings ?? []).map((f) => ({ ...f, project })))
    .sort((a, b) => b.last_seen_at.localeCompare(a.last_seen_at))
    .slice(0, LIMIT);
  const campaigns = projects
    .flatMap((project, i) =>
      (overviews[i]?.scorecard?.recent ?? []).map((c) => ({ ...c, project })),
    )
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, LIMIT);
  const row = 'flex items-center gap-3 px-4 py-3 text-sm hover:bg-raised/50 sm:px-5';

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader title="Latest open findings" />
        {findings.length ? (
          <ul className="divide-y divide-line">
            {findings.map((f) => (
              <li key={f.id}>
                <Link href={`/p/${f.project.id}/findings/${f.id}`} className={row}>
                  <SeverityBadge severity={f.severity} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{f.title}</span>
                    <span className="block truncate text-xs text-faint">
                      {f.project.name} · {f.code}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs text-faint">{ago(f.last_seen_at)}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : loading ? (
          <RowsSkeleton />
        ) : (
          <CardBody>
            <p className="text-sm text-muted">No open findings.</p>
          </CardBody>
        )}
      </Card>
      <Card>
        <CardHeader title="Recent campaigns" />
        {campaigns.length ? (
          <ul className="divide-y divide-line">
            {campaigns.map((c) => (
              <li key={c.id} className="flex items-center hover:bg-raised/50">
                <Link
                  href={`/p/${c.project.id}/live?c=${c.id}`}
                  className={cn(row, 'min-w-0 flex-1 hover:bg-transparent')}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{c.name}</span>
                    <span className="block truncate text-xs text-faint">
                      {c.project.name} · {c.code} · {ago(c.created_at)}
                    </span>
                  </span>
                  <span className="hidden shrink-0 text-xs tabular-nums text-muted sm:inline">
                    {gotThrough(c)} {gotThrough(c) === 1 ? 'attack' : 'attacks'} worked
                    {c.false_alarms ? ` · ${c.false_alarms} false alarm` : ''}
                  </span>
                  <CampaignStatusBadge status={c.status} />
                </Link>
                {FINISHED.includes(c.status) ? (
                  <Link
                    href={`/reports/${c.project.id}/${c.id}`}
                    title={`Report for ${c.code}`}
                    className="mr-3 inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-accent hover:bg-accent/10 sm:mr-4"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Report</span>
                  </Link>
                ) : (
                  <span className="mr-3 w-[30px] shrink-0 sm:mr-4 sm:w-[70px]" />
                )}
              </li>
            ))}
          </ul>
        ) : loading ? (
          <RowsSkeleton />
        ) : (
          <CardBody>
            <p className="text-sm text-muted">No tests yet. Open a project above and plan one.</p>
          </CardBody>
        )}
      </Card>
    </div>
  );
}
