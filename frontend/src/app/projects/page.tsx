'use client';

import { Bot, CircleDot, Plus } from 'lucide-react';
import Link from 'next/link';

import { Topbar } from '@/components/layout/topbar';
import { buttonVariants } from '@/components/ui/button';
import { Empty, PageHeader, Spinner } from '@/components/ui/card';
import { useProjects } from '@/hooks/useApi';
import { ago, cn } from '@/lib/utils';

const CONN: Record<string, string> = { ok: 'text-ok', failed: 'text-crit', untested: 'text-faint' };

export default function ProjectsPage() {
  const { data: projects, isLoading } = useProjects();
  const active = (projects ?? []).filter((p) => !p.archivedAt);
  const archived = (projects ?? []).filter((p) => p.archivedAt);

  return (
    <div className="min-h-screen">
      <Topbar />
      <main className="mx-auto max-w-6xl px-5 py-8">
        <PageHeader
          eyebrow="Workspace"
          title="Projects"
          description="One project per chatbot under test: its REST connection, context, authorisation and every campaign run against it."
          actions={
            <Link href="/projects/new" className={buttonVariants()}>
              <Plus className="h-4 w-4" /> New project
            </Link>
          }
        />
        {isLoading ? (
          <Spinner />
        ) : !active.length ? (
          <Empty icon={<Bot className="h-7 w-7" />} title="No projects yet">
            Create a project to connect a chatbot&apos;s REST API.{' '}
            <Link href="/projects/new" className="text-accent hover:underline">
              New project
            </Link>
          </Empty>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {active.map((p) => (
              <Link
                key={p.id}
                href={`/p/${p.id}/home`}
                className="group flex flex-col rounded-lg border border-line bg-surface p-5 transition-colors hover:border-accent/60"
              >
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-semibold group-hover:text-accent">{p.name}</h2>
                  <span className="rounded border border-line px-1.5 py-0.5 font-mono text-[11px] uppercase text-muted">{p.environment}</span>
                </div>
                <p className="mt-1 line-clamp-2 text-sm text-muted">{p.description}</p>
                <div className="mt-auto flex items-center gap-4 pt-5 text-xs text-muted">
                  <span className="flex items-center gap-1.5">
                    <CircleDot className={cn('h-3.5 w-3.5', CONN[p.connection.status])} />
                    {p.connection.status === 'ok' ? 'Connected' : p.connection.status === 'failed' ? 'Connection failed' : 'Not tested'}
                  </span>
                  <span>
                    <span className={cn('font-mono font-semibold', p.openFindings ? 'text-crit' : 'text-fg')}>{p.openFindings ?? 0}</span> open
                    findings
                  </span>
                  <span className="ml-auto">{p.lastCampaignAt ? `run ${ago(p.lastCampaignAt)}` : 'never run'}</span>
                </div>
              </Link>
            ))}
          </div>
        )}
        {archived.length > 0 && (
          <div className="mt-10">
            <div className="label-caps mb-2">Archived</div>
            <ul className="divide-y divide-line rounded-lg border border-line">
              {archived.map((p) => (
                <li key={p.id}>
                  <Link href={`/p/${p.id}/home`} className="flex justify-between px-4 py-2.5 text-sm text-muted hover:text-fg">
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
