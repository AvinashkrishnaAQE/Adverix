'use client';

import { Lock } from 'lucide-react';
import Link from 'next/link';

import { AppShell } from '@/components/layout/app-shell';
import { Card, Empty, PageHeader, Stat } from '@/components/ui/card';
import { UsersSkeleton } from '@/components/ui/skeleton';
import { useMe, useWorkspaceOverview } from '@/hooks/useApi';
import { PROJECT_ROLE_LABEL } from '@/lib/roles';
import type { ProjectRole, WorkspaceOverview } from '@/lib/types';
import { ago, cn, dateTime } from '@/lib/utils';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "1 Project admin · 2 Testers · 1 Viewer" */
function membersLine(m: Record<ProjectRole, number>): string {
  const parts = (['admin', 'tester', 'viewer'] as const)
    .filter((r) => m[r] > 0)
    .map((r) => plural(m[r], PROJECT_ROLE_LABEL[r]));
  return parts.length ? parts.join(' · ') : 'Nobody';
}

type Row = WorkspaceOverview['projects']['list'][number];

function ProjectLine({ p }: { p: Row }) {
  const total = p.members.admin + p.members.tester + p.members.viewer;
  return (
    <li
      className={cn(
        'grid gap-x-4 gap-y-1 px-4 py-3 sm:px-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1.2fr)_minmax(0,1fr)_150px_130px] lg:items-center',
        p.archivedAt && 'opacity-60',
      )}
    >
      <span className="min-w-0">
        <span className="flex items-center gap-2">
          {p.youAreMember ? (
            <Link
              href={`/p/${p.id}/home`}
              className="truncate text-sm font-semibold hover:text-accent"
            >
              {p.name}
            </Link>
          ) : (
            <span
              className="truncate text-sm font-semibold"
              title="You're not on this project, so you can't open it"
            >
              {p.name}
            </span>
          )}
          <span className="shrink-0 rounded border border-line px-1.5 text-[11px] uppercase text-muted">
            {p.environment}
          </span>
          {p.archivedAt && <span className="shrink-0 text-[11px] text-faint">Archived</span>}
        </span>
        {!p.youAreMember && (
          <span className="mt-0.5 flex items-center gap-1 text-[11px] text-faint">
            <Lock className="h-3 w-3" aria-hidden /> Not on this project
          </span>
        )}
      </span>
      <span className="text-xs">
        <span className="font-medium">{plural(total, 'member')}</span>
        <span className="block text-muted">{membersLine(p.members)}</span>
      </span>
      <span className="min-w-0 text-xs">
        <span className="text-muted lg:hidden">Project admins: </span>
        <span className="truncate">{p.adminNames.length ? p.adminNames.join(', ') : 'None'}</span>
      </span>
      <span className="text-xs text-muted" title={dateTime(p.createdAt)}>
        Created {ago(p.createdAt)}
        {p.createdByName && <span className="block text-faint">by {p.createdByName}</span>}
      </span>
      <span className="text-xs text-muted">
        {p.lastTestAt ? (
          <span title={dateTime(p.lastTestAt)}>Last test {ago(p.lastTestAt)}</span>
        ) : (
          'No tests yet'
        )}
      </span>
    </li>
  );
}

/**
 * Workspace monitoring for workspace admins: how many projects and people there are, and who runs
 * each project. Numbers and names only; what happens inside a project stays with its members.
 */
export default function WorkspaceOverviewPage() {
  const { data: me } = useMe();
  const isAdmin = me?.role === 'admin';
  const { data, isLoading } = useWorkspaceOverview(isAdmin);

  return (
    <AppShell>
      {!me || (isAdmin && isLoading) ? (
        <UsersSkeleton />
      ) : !isAdmin || !data ? (
        <Empty icon={<Lock className="h-6 w-6" />} title="Only workspace admins can see this" />
      ) : (
        <div className="space-y-6">
          <PageHeader
            eyebrow="Workspace"
            title="Overview"
            description="How the workspace is doing at a glance. You see numbers and names only: what happens inside a project stays with the people on it."
          />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat
              label="Projects"
              value={data.projects.active}
              sub={`active · ${data.projects.archived} archived`}
            />
            <Stat label="People" value={data.people.total} sub={`${data.people.active} active`} />
            <Stat
              label="Invited"
              value={data.people.invited}
              sub="haven't set a password yet"
              tone={data.people.invited ? 'text-med' : undefined}
            />
            <Stat label="Blocked" value={data.people.blocked} sub="can't sign in" />
          </div>
          <Card>
            <div className="hidden grid-cols-[minmax(0,1.1fr)_minmax(0,1.2fr)_minmax(0,1fr)_150px_130px] gap-x-4 border-b border-line px-5 py-2 text-xs font-medium text-muted lg:grid">
              <span>Project</span>
              <span>Members</span>
              <span>Project admins</span>
              <span>Created</span>
              <span>Activity</span>
            </div>
            {data.projects.list.length ? (
              <ul className="divide-y divide-line">
                {data.projects.list.map((p) => (
                  <ProjectLine key={p.id} p={p} />
                ))}
              </ul>
            ) : (
              <p className="px-5 py-6 text-sm text-muted">No projects yet.</p>
            )}
          </Card>
          <p className="text-xs text-faint">
            To work inside a project, ask one of its Project admins to add you.
          </p>
        </div>
      )}
    </AppShell>
  );
}
