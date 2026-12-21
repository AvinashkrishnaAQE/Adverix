'use client';

import { ArchiveRestore } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { useRestoreProject } from '@/hooks/useApi';
import { errorMessage } from '@/lib/api';
import type { Project } from '@/lib/types';
import { can } from '@/lib/roles';

/**
 * "Restore project" for an archived project: editable again and tests can run. Shown only to the
 * people who may archive (Red team admins and workspace admins); renders nothing for anyone else.
 */
export function RestoreProjectButton({
  project,
  size = 'sm',
}: {
  project: Pick<Project, 'id' | 'name' | 'role' | 'archivedAt'>;
  size?: 'sm' | 'md';
}) {
  const restore = useRestoreProject(project.id);
  if (!project.archivedAt || !can(project, 'manage')) return null;

  async function go() {
    try {
      await restore.mutateAsync();
      toast.success(`${project.name} is active again.`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <Button variant="secondary" size={size} onClick={go} loading={restore.isPending}>
      <ArchiveRestore className="h-4 w-4" /> Restore project
    </Button>
  );
}
