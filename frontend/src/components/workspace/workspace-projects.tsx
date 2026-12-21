'use client';

import { Lock, UserRoundX } from 'lucide-react';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';

import { Card, PageHeader } from '@/components/ui/card';
import { Bone } from '@/components/ui/skeleton';
import { useWorkspaceOverview } from '@/hooks/useApi';
import type { WorkspaceOverview } from '@/lib/types';
import { ago, cn, dateTime } from '@/lib/utils';

import {
  needsAdmin,
  projectStatus,
  QUIET_DAYS,
  STATUS_HINT,
  STATUS_LABEL,
  STATUS_TONE,
  type ProjectStatus,
  type WorkspaceProject,
} from './project-status';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ---------------------------------------------------------------- summary strip

function Figure({
  label,
  value,
  sub,
  tone,
  className,
  children,
}: {
  label: string;
  value: number | string;
  sub: string;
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

function Summary({ list }: { list: WorkspaceProject[] }) {
  const live = list.filter((p) => !p.archivedAt);
  const count = (s: ProjectStatus) => list.filter((p) => projectStatus(p) === s).length;
  const tested = count('active');
  const tests30 = live.reduce((n, p) => n + p.tests30d, 0);
  const share = live.length ? tested / live.length : 0;
  return (
    // 1px gaps over the line colour draw the dividers at every width; spans keep rows full.
    <Card className="grid grid-cols-2 gap-px overflow-hidden bg-line sm:grid-cols-6 lg:grid-cols-5">
      <Figure
        className="col-span-2 lg:col-span-1"
        label="Active projects"
        value={live.length}
        sub={`${count('archived')} archived`}
      />
      <Figure
        className="sm:col-span-2 lg:col-span-1"
        label="Tested in last 30 days"
        value={live.length ? `${tested} of ${live.length}` : '0'}
        sub={live.length ? `${Math.round(share * 100)}% of active projects` : 'No active projects'}
      >
        <div
          className="mt-2 h-1.5 overflow-hidden rounded-full bg-accent/15"
          role="img"
          aria-label={`${tested} of ${live.length} active projects tested in the last 30 days`}
        >
          <div className="h-full rounded-full bg-accent" style={{ width: `${share * 100}%` }} />
        </div>
      </Figure>
      <Figure
        className="sm:col-span-2 lg:col-span-1"
        label="Gone quiet"
        value={count('quiet')}
        sub={`No test in ${QUIET_DAYS}+ days`}
        tone={count('quiet') ? 'text-med' : undefined}
      />
      <Figure
        className="sm:col-span-3 lg:col-span-1"
        label="Never tested"
        value={count('never')}
        sub="Waiting for a first test"
      />
      <Figure
        className="sm:col-span-3 lg:col-span-1"
        label="Tests in last 30 days"
        value={tests30}
        sub={`Across ${plural(live.filter((p) => p.tests30d).length, 'project')}`}
      />
    </Card>
  );
}

// ---------------------------------------------------------------- activity per project

/** Eight tiny weekly columns on a shared scale, so rows compare with each other. */
function WeeklyMini({ counts, top }: { counts: number[]; top: number }) {
  const total = counts.reduce((a, b) => a + b, 0);
  return (
    <span
      className="flex h-6 items-end gap-[3px]"
      role="img"
      aria-label={`${plural(total, 'test')} in the last 8 weeks, ${counts.at(-1) ?? 0} this week`}
      title={`Tests per week, oldest first: ${counts.join(', ')}`}
    >
      {counts.map((n, i) => (
        <span
          key={i}
          className={cn(
            'w-1.5 rounded-t-[2px]',
            n === 0
              ? 'h-[2px] rounded-none bg-line'
              : i === counts.length - 1
                ? 'bg-accent'
                : 'bg-accent/55',
          )}
          style={n ? { height: `${Math.max(15, (n / top) * 100)}%` } : undefined}
        />
      ))}
    </span>
  );
}

// ---------------------------------------------------------------- list

type Filter = 'all' | ProjectStatus;
const FILTERS: Filter[] = ['all', 'active', 'quiet', 'never', 'archived'];
const FILTER_LABEL: Record<Filter, string> = { ...STATUS_LABEL, all: 'All' };
const URGENCY: Record<ProjectStatus, number> = { quiet: 1, never: 2, active: 3, archived: 4 };

const GRID =
  'md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_88px_minmax(0,0.7fr)_minmax(0,0.9fr)_minmax(0,0.9fr)]';

function Row({ p, top }: { p: WorkspaceProject; top: number }) {
  const status = projectStatus(p);
  return (
    <li
      className={cn(
        'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3.5 sm:px-5 md:gap-y-0',
        GRID,
        status === 'archived' && 'opacity-60',
      )}
    >
      <span className="min-w-0">
        {p.youAreMember ? (
          <Link
            href={`/p/${p.id}/home`}
            className="block truncate text-sm font-semibold hover:text-accent"
          >
            {p.name}
          </Link>
        ) : (
          <span
            className="block truncate text-sm font-semibold"
            title="You're not on this project, so you can't open it"
          >
            {p.name}
          </span>
        )}
        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-faint">
          <span className="rounded border border-line px-1.5 uppercase text-muted">
            {p.environment}
          </span>
          {!p.youAreMember && (
            <span className="inline-flex items-center gap-1">
              <Lock className="h-3 w-3" aria-hidden /> Not on this project
            </span>
          )}
        </span>
      </span>
      <span className="flex flex-wrap justify-end gap-1.5 md:justify-start">
        <span
          title={STATUS_HINT[status]}
          className={cn(
            'rounded-full border px-2 py-0.5 text-[11px] font-medium',
            STATUS_TONE[status],
          )}
        >
          {STATUS_LABEL[status]}
        </span>
        {needsAdmin(p) && (
          <span
            title="Nobody on it can manage its people or settings."
            className="inline-flex items-center gap-1 rounded-full border border-crit/30 bg-crit/10 px-2 py-0.5 text-[11px] font-medium text-crit"
          >
            <UserRoundX className="h-3 w-3" aria-hidden /> No Red team admin
          </span>
        )}
      </span>
      <span className="col-span-2 flex items-center gap-4 text-xs text-muted md:contents">
        <WeeklyMini counts={p.weekly} top={top} />
        <span>
          <span className="font-semibold tabular-nums text-fg">{p.tests30d}</span>
          <span className="md:hidden"> in 30 days</span>
          <span className="block text-faint max-md:hidden">
            {p.testsTotal > p.tests30d ? `${p.testsTotal} all time` : ' '}
          </span>
        </span>
        <span title={p.lastTestAt ? dateTime(p.lastTestAt) : undefined}>
          {p.lastTestAt ? (
            <>
              <span className="md:hidden">Last test </span>
              {ago(p.lastTestAt)}
            </>
          ) : (
            'No tests yet'
          )}
        </span>
        <span className="max-md:hidden" title={dateTime(p.createdAt)}>
          {ago(p.createdAt)}
          {p.createdByName && <span className="block text-faint">by {p.createdByName}</span>}
        </span>
      </span>
    </li>
  );
}

function ProjectList({ list }: { list: WorkspaceProject[] }) {
  const [filter, setFilter] = useState<Filter>('all');
  const counts = Object.fromEntries(
    FILTERS.map((f) => [
      f,
      f === 'all'
        ? list.filter((p) => !p.archivedAt).length
        : list.filter((p) => projectStatus(p) === f).length,
    ]),
  ) as Record<Filter, number>;
  const shown = list
    .filter((p) => (filter === 'all' ? !p.archivedAt : projectStatus(p) === filter))
    .sort(
      (a, b) =>
        Number(needsAdmin(b)) - Number(needsAdmin(a)) ||
        URGENCY[projectStatus(a)] - URGENCY[projectStatus(b)] ||
        a.name.localeCompare(b.name),
    );
  const top = Math.max(1, ...list.flatMap((p) => p.weekly));

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Show projects">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors',
              filter === f
                ? 'border-accent/40 bg-accent/15 text-fg'
                : 'border-line text-muted hover:border-faint hover:text-fg',
            )}
          >
            {FILTER_LABEL[f]}
            <span className={cn('tabular-nums', filter === f ? 'text-accent' : 'text-faint')}>
              {counts[f]}
            </span>
          </button>
        ))}
      </div>
      <Card>
        <div
          className={cn(
            'hidden gap-x-4 border-b border-line px-5 py-2 text-xs font-medium text-muted md:grid',
            GRID,
          )}
        >
          <span>Project</span>
          <span>Status</span>
          <span>Last 8 weeks</span>
          <span>Tests, 30 days</span>
          <span>Last test</span>
          <span>Created</span>
        </div>
        {shown.length ? (
          <ul className="divide-y divide-line">
            {shown.map((p) => (
              <Row key={p.id} p={p} top={top} />
            ))}
          </ul>
        ) : (
          <p className="px-5 py-8 text-center text-sm text-muted">
            {list.length
              ? filter === 'all'
                ? 'No active projects. Archived ones are under Archived.'
                : `No projects are "${FILTER_LABEL[filter]}" right now.`
              : 'No projects yet. They appear here as soon as a Red team admin creates one.'}
          </p>
        )}
      </Card>
    </section>
  );
}

// ---------------------------------------------------------------- page

function Loading() {
  return (
    <div className="space-y-6">
      <Bone className="h-28 w-full" />
      <Bone className="h-8 w-80 max-w-full" />
      <Bone className="h-64 w-full" />
    </div>
  );
}

/**
 * The workspace admin's Projects page: every project in the workspace with how much it is being
 * tested. Activity only; results stay with each project's team.
 */
export function WorkspaceProjects() {
  const { data, isLoading, isError } = useWorkspaceOverview(true);
  return (
    <div className="space-y-6">
      <PageHeader
        title="Projects"
        description="Every project in the workspace and how much each one is being tested. You see activity only: results stay with each project's team."
      />
      {isLoading ? (
        <Loading />
      ) : isError || !data ? (
        <Card className="px-5 py-6 text-sm text-muted">
          Couldn&apos;t load the projects. Refresh the page to try again.
        </Card>
      ) : (
        <ProjectsBody data={data} />
      )}
    </div>
  );
}

function ProjectsBody({ data }: { data: WorkspaceOverview }) {
  const list = data.projects.list;
  return (
    <>
      <Summary list={list} />
      <ProjectList list={list} />
      <p className="flex items-start gap-2 text-xs text-faint">
        <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        To work inside a project, ask one of its Red team admins to add you.
      </p>
    </>
  );
}
