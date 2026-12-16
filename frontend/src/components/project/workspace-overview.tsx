'use client';

import { FileText } from 'lucide-react';
import Link from 'next/link';

import { CampaignStatusBadge, SeverityBadge } from '@/components/ui/badges';
import { Card, CardBody, CardHeader, Stat } from '@/components/ui/card';
import { RowsSkeleton } from '@/components/ui/skeleton';
import type { useProjectOverviews } from '@/hooks/useApi';
import type { Project, Severity } from '@/lib/types';
import { gotThrough } from '@/lib/false-alarms';
import { ago, cn } from '@/lib/utils';

const FINISHED = ['completed', 'stopped', 'budget_exhausted', 'failed'];

type Overview = ReturnType<typeof useProjectOverviews>[number];
const LIMIT = 6;

/** Totals across every active project. */
export function WorkspaceSummary({
  projects,
  overviews,
}: {
  projects: Project[];
  overviews: Overview[];
}) {
  const connected = projects.filter((p) => p.connection.status === 'ok').length;
  const open = projects.reduce((n, p) => n + (p.openFindings ?? 0), 0);
  const lastRun = projects
    .map((p) => p.lastCampaignAt)
    .filter((at): at is string => Boolean(at))
    .sort()
    .at(-1);
  const loaded = overviews.every((o) => o.scorecard);
  const total = (s: Severity) => overviews.reduce((n, o) => n + (o.scorecard?.open[s] ?? 0), 0);

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Stat label="Projects" value={projects.length} sub="One per chatbot under test" />
      <Stat
        label="Connected"
        value={`${connected}/${projects.length}`}
        sub="Connection test passed"
      />
      <Stat
        label="Open findings"
        value={open}
        tone={open ? 'text-crit' : undefined}
        sub={
          loaded ? `${total('Critical')} critical · ${total('High')} high` : 'Across all projects'
        }
      />
      <Stat
        label="Last run"
        value={<span className="text-lg">{lastRun ? ago(lastRun) : 'Never'}</span>}
        sub={lastRun ? 'Most recent campaign' : 'No campaign launched yet'}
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
                  <span className="shrink-0 font-mono text-xs tabular-nums text-muted">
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
