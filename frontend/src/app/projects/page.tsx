'use client';

import { Archive, Bot, ChevronRight, Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

import { AppShell } from '@/components/layout/app-shell';
import { ProjectRow } from '@/components/project/project-row';
import { RestoreProjectButton } from '@/components/project/restore-project';
import { WorkspaceActivity, WorkspaceSummary } from '@/components/project/workspace-overview';
import { WorkspaceProjects } from '@/components/workspace/workspace-projects';
import { buttonVariants } from '@/components/ui/button';
import { Empty, PageHeader } from '@/components/ui/card';
import { ProjectsSkeleton } from '@/components/ui/skeleton';
import { useMe, useProjectOverviews, useProjects, useTeams } from '@/hooks/useApi';
import type { Project, ProjectPeople } from '@/lib/types';
import { ago, cn } from '@/lib/utils';
import { RoleTag } from '@/components/project/role-badge';
import { can, canCreateProjects, CREATE_PROJECT_LOCK } from '@/lib/roles';
import { NoProjectsYet, YourRoles } from '@/components/project/member-pieces';

type Overview = ReturnType<typeof useProjectOverviews>[number];
type Filter = 'all' | 'attention' | 'running' | 'disconnected';
type Sort = 'name' | 'score' | 'recent';

const FILTER_LABEL: Record<Filter, string> = {
  all: 'All',
  attention: 'Needs attention',
  running: 'Running',
  disconnected: 'Not connected',
};
const SORT_LABEL: Record<Sort, string> = {
  name: 'Name',
  score: 'Lowest score first',
  recent: 'Last tested',
};

const isRunning = (o: Overview | undefined) =>
  Boolean(o?.scorecard?.recent.some((c) => c.status === 'running' || c.status === 'queued'));

/**
 * Serious findings for everyone; a broken connection or unfinished setup only for those who can
 * fix it (Red team testers, Red team admins); waiting invites only for Red team admins.
 */
function needsAttention(p: Project, o: Overview | undefined, team: ProjectPeople | undefined) {
  const serious = (o?.scorecard?.open.Critical ?? 0) + (o?.scorecard?.open.High ?? 0);
  const setup =
    can(p, 'work') && (p.connection.status !== 'ok' || (o?.readiness ? !o.readiness.ready : false));
  const invites =
    can(p, 'manage') && Boolean(team?.members.some((m) => m.invitePending && m.isActive));
  return serious > 0 || setup || invites;
}

export default function ProjectsPage() {
  const { data: me } = useMe();
  const { data: projects, isLoading } = useProjects();
  const active = (projects ?? []).filter((p) => !p.archivedAt);
  const archived = (projects ?? []).filter((p) => p.archivedAt);
  const overviews = useProjectOverviews(active.map((p) => p.id));
  const teamQueries = useTeams(me?.role === 'admin' ? [] : active.map((p) => p.id));
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<Sort>('name');

  const rows = active.map((project, i) => ({
    project,
    overview: overviews[i]!,
    team: teamQueries[i]?.data,
  }));
  const match: Record<Filter, (r: (typeof rows)[number]) => boolean> = {
    all: () => true,
    attention: (r) => needsAttention(r.project, r.overview, r.team),
    running: (r) => isRunning(r.overview),
    disconnected: (r) => r.project.connection.status !== 'ok',
  };
  const shown = rows.filter(match[filter]).sort((a, b) => {
    if (sort === 'score') {
      const x = a.overview.scorecard?.score ?? Infinity;
      const y = b.overview.scorecard?.score ?? Infinity;
      if (x !== y) return x - y;
    }
    if (sort === 'recent') {
      const d = (b.project.lastCampaignAt ?? '').localeCompare(a.project.lastCampaignAt ?? '');
      if (d) return d;
    }
    return a.project.name.localeCompare(b.project.name);
  });

  // Workspace admins monitor every project instead of working inside their own.
  if (me?.role === 'admin')
    return (
      <AppShell>
        <WorkspaceProjects />
      </AppShell>
    );

  return (
    <AppShell>
      <PageHeader
        title="Projects"
        description={
          canCreateProjects(me?.role)
            ? 'One project per chatbot you test: how to reach it, what it must never do, who approved testing, and every test run against it.'
            : "The chatbots you've been added to, how safe each one is, and what you can do on each."
        }
        actions={
          canCreateProjects(me?.role) ? (
            <Link href="/projects/new" className={buttonVariants()}>
              <Plus className="h-4 w-4" /> New project
            </Link>
          ) : undefined
        }
      />
      {isLoading ? (
        <ProjectsSkeleton />
      ) : !active.length && me?.role === 'member' ? (
        <NoProjectsYet me={me} />
      ) : !active.length ? (
        <Empty icon={<Bot className="h-7 w-7" />} title="No projects yet">
          {canCreateProjects(me?.role) ? (
            <>
              Create a project to connect a chatbot&apos;s REST API.{' '}
              <Link href="/projects/new" className="text-accent hover:underline">
                New project
              </Link>
            </>
          ) : me ? (
            CREATE_PROJECT_LOCK[me.role]
          ) : null}
        </Empty>
      ) : (
        <div className="space-y-6">
          {me?.role === 'member' && <YourRoles projects={active} />}
          <WorkspaceSummary projects={active} overviews={overviews} />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Show projects">
              {(Object.keys(FILTER_LABEL) as Filter[]).map((f) => (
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
                    {rows.filter(match[f]).length}
                  </span>
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-xs text-muted">
              Sort by
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as Sort)}
                className="h-8 rounded-md border border-line bg-raised px-2 text-xs text-fg focus:border-accent focus:outline-none"
              >
                {(Object.keys(SORT_LABEL) as Sort[]).map((k) => (
                  <option key={k} value={k}>
                    {SORT_LABEL[k]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {shown.length ? (
            <ul className="space-y-3" aria-label="Active projects">
              {shown.map((r) => (
                <ProjectRow
                  key={r.project.id}
                  project={r.project}
                  overview={r.overview}
                  team={r.team}
                />
              ))}
            </ul>
          ) : (
            <p className="rounded-lg border border-dashed border-line px-5 py-8 text-center text-sm text-muted">
              {filter === 'running'
                ? 'No test is running right now.'
                : filter === 'disconnected'
                  ? 'Every project is connected.'
                  : 'Nothing needs your attention. Nice.'}{' '}
              <button
                type="button"
                onClick={() => setFilter('all')}
                className="font-medium text-accent hover:underline"
              >
                Show all
              </button>
            </p>
          )}
          <WorkspaceActivity projects={active} overviews={overviews} />
        </div>
      )}
      {archived.length > 0 && (
        <details className="group/arch mt-10">
          <summary className="flex w-fit cursor-pointer list-none items-center gap-2 rounded-md px-1 py-1 text-sm font-medium text-muted transition-colors hover:text-fg [&::-webkit-details-marker]:hidden">
            <ChevronRight className="h-4 w-4 transition-transform group-open/arch:rotate-90" />
            <Archive className="h-4 w-4" />
            Archived ({archived.length})
          </summary>
          <p className="mb-2 mt-1 pl-1 text-xs text-faint">
            Read-only. Their tests, findings and reports are kept.
          </p>
          <ul className="divide-y divide-line rounded-lg border border-line">
            {archived.map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-4 py-2.5 hover:bg-raised/40">
                <Link
                  href={`/p/${p.id}/home`}
                  className="min-w-0 flex-1 text-sm text-fg/85 hover:text-fg"
                >
                  <span className="block truncate font-medium">{p.name}</span>
                  <span className="block text-xs text-faint">
                    archived {ago(p.archivedAt)} · {p.environment}
                  </span>
                </Link>
                {p.role && <RoleTag role={p.role} />}
                <RestoreProjectButton project={p} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </AppShell>
  );
}
