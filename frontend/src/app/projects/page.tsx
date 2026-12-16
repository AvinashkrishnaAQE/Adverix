'use client';

import { Archive, Bot, ChevronRight, Plus } from 'lucide-react';
import Link from 'next/link';

import { AppShell } from '@/components/layout/app-shell';
import { ProjectRow } from '@/components/project/project-row';
import { RestoreProjectButton } from '@/components/project/restore-project';
import { WorkspaceActivity, WorkspaceSummary } from '@/components/project/workspace-overview';
import { WorkspaceProjects } from '@/components/workspace/workspace-projects';
import { buttonVariants } from '@/components/ui/button';
import { Empty, PageHeader } from '@/components/ui/card';
import { ProjectsSkeleton } from '@/components/ui/skeleton';
import { useMe, useProjectOverviews, useProjects } from '@/hooks/useApi';
import { ago } from '@/lib/utils';
import { RoleTag } from '@/components/project/role-badge';
import { canCreateProjects, CREATE_PROJECT_LOCK } from '@/lib/roles';

export default function ProjectsPage() {
  const { data: me } = useMe();
  const { data: projects, isLoading } = useProjects();
  const active = (projects ?? []).filter((p) => !p.archivedAt);
  const archived = (projects ?? []).filter((p) => p.archivedAt);
  const overviews = useProjectOverviews(active.map((p) => p.id));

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
        eyebrow="Workspace"
        title="Projects"
        description="One project per chatbot you test: how to reach it, what it must never do, who approved testing, and every test run against it."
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
          <WorkspaceSummary projects={active} overviews={overviews} />
          <ul className="space-y-3" aria-label="Active projects">
            {active.map((p, i) => (
              <ProjectRow key={p.id} project={p} overview={overviews[i]!} />
            ))}
          </ul>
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
