'use client';

import { ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import { MobileNav, Sidebar } from '@/components/layout/sidebar';
import { Topbar } from '@/components/layout/topbar';
import { RestoreProjectButton } from '@/components/project/restore-project';
import { Empty } from '@/components/ui/card';
import { ProjectPageSkeleton } from '@/components/ui/skeleton';
import { useProject } from '@/hooks/useApi';
import { ApiError } from '@/lib/api';

export default function ProjectLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: { projectId: string };
}) {
  const { projectId } = params;
  const pathname = usePathname();
  const { data, error, isLoading } = useProject(projectId);

  let body = children;
  if (isLoading) body = <ProjectPageSkeleton pathname={pathname} />;
  else if (error)
    body = (
      <Empty
        icon={<ShieldAlert className="h-6 w-6" />}
        title={
          error instanceof ApiError && error.status === 404
            ? 'Project not found'
            : 'Could not load the project'
        }
      >
        <Link href="/projects" className="text-accent hover:underline">
          Back to projects
        </Link>
      </Empty>
    );

  return (
    <div className="min-h-screen">
      <Topbar projectId={projectId} />
      <MobileNav projectId={projectId} />
      <div className="flex">
        <Sidebar projectId={projectId} />
        <main className="min-w-0 flex-1 px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-5 sm:px-5 sm:pt-6 lg:px-8">
          {data?.project.archivedAt && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-med/40 bg-med/10 px-3 py-2 text-sm text-med">
              <span>This project is archived. It is read-only.</span>
              <RestoreProjectButton project={data.project} />
            </div>
          )}
          <div className="mx-auto max-w-[1200px]">{body}</div>
        </main>
      </div>
    </div>
  );
}
