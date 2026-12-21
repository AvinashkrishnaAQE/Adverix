'use client';

import { Lock } from 'lucide-react';
import { Suspense } from 'react';

import { AuditList } from '@/components/audit/audit-list';
import { Empty, PageHeader } from '@/components/ui/card';
import { RowsSkeleton } from '@/components/ui/skeleton';
import { useProject, useRedTeamAdminNames } from '@/hooks/useApi';
import { can, lockReason } from '@/lib/roles';

/** This project's own audit log. Only its Red team admins can open it; nobody else ever sees it. */
export default function ProjectAuditPage({ params }: { params: { projectId: string } }) {
  const { projectId } = params;
  const { data: pr } = useProject(projectId);
  const admins = useRedTeamAdminNames(projectId);
  if (!pr) return <RowsSkeleton rows={8} />;
  const project = pr.project;

  if (!can(project, 'manage'))
    return (
      <Empty icon={<Lock className="h-6 w-6" />} title="Only Red team admins can see this log">
        {lockReason(project, 'manage', admins)}
      </Empty>
    );

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={project.name}
        title="Audit log"
        description={`Everything done on ${project.name}, by whom and when. Only this project's Red team admins can see it. Entries can't be changed or deleted.`}
      />
      <Suspense fallback={<RowsSkeleton rows={8} />}>
        <AuditList scope={{ kind: 'project', projectId }} />
      </Suspense>
    </div>
  );
}
