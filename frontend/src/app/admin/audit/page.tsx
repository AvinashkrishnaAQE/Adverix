'use client';

import { Lock } from 'lucide-react';
import { Suspense } from 'react';

import { AuditList } from '@/components/audit/audit-list';
import { AppShell } from '@/components/layout/app-shell';
import { Empty, PageHeader } from '@/components/ui/card';
import { AuditSkeleton, RowsSkeleton } from '@/components/ui/skeleton';
import { useMe } from '@/hooks/useApi';

/** The workspace log: sign-ins, invites and access changes. Never anything from inside a project. */
export default function AuditPage() {
  const { data: me } = useMe();
  const isAdmin = me?.role === 'admin';

  return (
    <AppShell>
      {!me ? (
        <AuditSkeleton />
      ) : !isAdmin ? (
        <Empty icon={<Lock className="h-6 w-6" />} title="Only workspace admins can see this log">
          Each project keeps its own audit log. Its Red team admins find it in the project.
        </Empty>
      ) : (
        <div className="space-y-5">
          <PageHeader
            eyebrow="Workspace"
            title="Audit log"
            description="Sign-ins, invites and access changes across Adverix. What happens inside a project is in that project's own log, which only its Red team admins can see."
          />
          <Suspense fallback={<RowsSkeleton rows={8} />}>
            <AuditList scope={{ kind: 'workspace' }} />
          </Suspense>
        </div>
      )}
    </AppShell>
  );
}
