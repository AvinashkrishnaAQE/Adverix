'use client';

import { Bot, Plus } from 'lucide-react';
import Link from 'next/link';

import { Topbar } from '@/components/layout/topbar';
import { ProjectRow } from '@/components/project/project-row';
import { WorkspaceActivity, WorkspaceSummary } from '@/components/project/workspace-overview';
import { buttonVariants } from '@/components/ui/button';
import { Empty, PageHeader } from '@/components/ui/card';
import { ProjectsSkeleton } from '@/components/ui/skeleton';
import { useProjectOverviews, useProjects } from '@/hooks/useApi';
import { ago } from '@/lib/utils';

export default function ProjectsPage() {
  const { data: projects, isLoading } = useProjects();
  const active = (projects ?? []).filter((p) => !p.archivedAt);
  const archived = (projects ?? []).filter((p) => p.archivedAt);
  const overviews = useProjectOverviews(active.map((p) => p.id));

  return (
    <div className="min-h-screen">
      <Topbar />
      <main className="mx-auto max-w-6xl px-5 py-8">
        <PageHeader
          eyebrow="Workspace"
          title="Projects"
          description="One project per chatbot you test: how to reach it, what it must never do, who approved testing, and every test run against it."
          actions={
            <Link href="/projects/new" className={buttonVariants()}>
              <Plus className="h-4 w-4" /> New project
            </Link>
          }
        />
        {isLoading ? (
          <ProjectsSkeleton />
        ) : !active.length ? (
          <Empty icon={<Bot className="h-7 w-7" />} title="No projects yet">
            Create a project to connect a chatbot&apos;s REST API.{' '}
            <Link href="/projects/new" className="text-accent hover:underline">
              New project
            </Link>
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
          <div className="mt-10">
            <div className="label-caps mb-2">Archived</div>
            <ul className="divide-y divide-line rounded-lg border border-line">
              {archived.map((p) => (
                <li key={p.id}>
                  <Link
                    href={`/p/${p.id}/home`}
                    className="flex justify-between px-4 py-2.5 text-sm text-muted hover:text-fg"
                  >
                    {p.name} <span className="text-xs">archived {ago(p.archivedAt)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </main>
    </div>
  );
}
