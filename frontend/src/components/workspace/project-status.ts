import type { WorkspaceOverview } from '@/lib/types';

export type WorkspaceProject = WorkspaceOverview['projects']['list'][number];

/** A project counts as quiet when its last test is this many days old or older. */
export const QUIET_DAYS = 30;

export type ProjectStatus = 'active' | 'quiet' | 'never' | 'archived';

export const STATUS_LABEL: Record<ProjectStatus, string> = {
  active: 'Being tested',
  quiet: 'Quiet',
  never: 'Never tested',
  archived: 'Archived',
};

export const STATUS_HINT: Record<ProjectStatus, string> = {
  active: `Tested in the last ${QUIET_DAYS} days.`,
  quiet: `No test in ${QUIET_DAYS}+ days. It may have stalled.`,
  never: 'No test has run yet.',
  archived: 'Read-only. Its history is kept.',
};

export const STATUS_TONE: Record<ProjectStatus, string> = {
  active: 'border-ok/30 bg-ok/10 text-ok',
  quiet: 'border-med/30 bg-med/10 text-med',
  never: 'border-line text-muted',
  archived: 'border-line text-faint',
};

export const daysSince = (iso: string) =>
  Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);

export function projectStatus(p: WorkspaceProject): ProjectStatus {
  if (p.archivedAt) return 'archived';
  if (!p.lastTestAt) return 'never';
  return daysSince(p.lastTestAt) >= QUIET_DAYS ? 'quiet' : 'active';
}

/** An active project nobody can manage: its Red team admins are gone or blocked. */
export const needsAdmin = (p: WorkspaceProject) => !p.archivedAt && p.members.red_team_admin === 0;
