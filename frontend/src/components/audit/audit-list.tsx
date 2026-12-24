'use client';

import {
  FolderKanban,
  KeyRound,
  LogIn,
  Radio,
  Scale,
  ShieldAlert,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useEffect } from 'react';

import { Card } from '@/components/ui/card';
import { Pagination } from '@/components/ui/pagination';
import { RowsSkeleton } from '@/components/ui/skeleton';
import { useAuditLog } from '@/hooks/useApi';
import { usePagination } from '@/hooks/usePagination';
import type { AuditEntry } from '@/lib/types';
import { ago, cn, dateTime } from '@/lib/utils';

/** Which log: the workspace one (workspace events only) or one project's own log. */
export type AuditLogScope = { kind: 'workspace' } | { kind: 'project'; projectId: string };

const FILTERS: Record<AuditLogScope['kind'], { prefix: string; label: string }[]> = {
  workspace: [
    { prefix: '', label: 'Everything' },
    { prefix: 'auth.', label: 'Sign-ins' },
    { prefix: 'user.', label: 'People' },
  ],
  project: [
    { prefix: '', label: 'Everything' },
    { prefix: 'project.', label: 'Project and people' },
    { prefix: 'campaign.', label: 'Tests' },
    { prefix: 'finding.', label: 'Findings' },
    { prefix: 'judge.', label: 'Judges' },
  ],
};

const ICON: Record<string, LucideIcon> = {
  auth: LogIn,
  user: Users,
  project: FolderKanban,
  campaign: Radio,
  finding: ShieldAlert,
  judge: Scale,
};

const str = (v: unknown) => (typeof v === 'string' ? v : null);

/** One plain sentence for an entry. Unknown actions fall back to their code. */
function describe(e: AuditEntry): string {
  const d = e.detail ?? {};
  const who = str(d.email) ?? 'someone';
  // The audit log is append-only, so old entries keep the role names they were written with
  // (project_admin, tester, viewer); the red_team_* names are what new entries use.
  const ROLE_WORDS: Record<string, string> = {
    admin: e.action.startsWith('project.') ? 'Red team admin' : 'Workspace admin',
    red_team_admin: 'Red team admin',
    member: 'Member',
    red_team_tester: 'Red team tester',
    red_team_viewer: 'Red team viewer',
    project_admin: 'Red team admin',
    tester: 'Red team tester',
    viewer: 'Red team viewer',
  };
  const roleOf = (v: unknown) => (str(v) ? (ROLE_WORDS[str(v)!] ?? str(v)) : null);
  const role = roleOf(d.role);
  switch (e.action) {
    case 'auth.login':
      return 'Signed in';
    case 'auth.login_failed':
      return `Failed sign-in attempt${str(d.email) ? ` for ${d.email}` : ''}`;
    case 'auth.logout':
      return 'Signed out';
    case 'auth.password_changed':
      return 'Changed their password';
    case 'auth.password_change_failed':
      return 'Tried to change their password with the wrong current one';
    case 'auth.session_revoked':
      return 'Signed out one of their other devices';
    case 'auth.sessions_revoked':
      return 'Signed out all their other devices';
    case 'auth.password_reset_requested':
      return 'Asked for a password reset link';
    case 'auth.password_reset_limited':
      return 'Asked for too many reset links (no email sent)';
    case 'auth.password_reset':
      return 'Reset their password with an emailed link';
    case 'auth.invite_accepted':
      return 'Accepted their invite and set a password';
    case 'user.created':
      return `Added ${who}${role ? ` as ${role}` : ''}`;
    case 'user.invite_resent':
      return `Sent ${who} a new invite`;
    case 'user.updated': {
      const bits = [
        role && `role to ${role}`,
        d.isActive === false && 'blocked their access',
        d.isActive === true && 'allowed their access again',
        str(d.name) && 'renamed them',
      ].filter(Boolean);
      return `Changed ${who}${bits.length ? `: ${bits.join(', ')}` : ''}`;
    }
    case 'project.created':
      return 'Created the project';
    case 'project.updated':
      return 'Edited the project';
    case 'project.connector_updated':
      return 'Changed how Provvex connects to the chatbot';
    case 'project.connection_tested':
      return d.ok === false ? 'Ran the connection test (it failed)' : 'Ran the connection test';
    case 'project.authorisation_recorded':
      return 'Recorded who approved testing';
    case 'project.archived':
      return 'Archived the project';
    case 'project.restored':
      return 'Restored the project from the archive';
    case 'project.member_added':
      return `Added ${who} to the project${role ? ` as ${role}` : ''}`;
    case 'project.member_role_changed':
      return `Changed ${who}'s role on the project${roleOf(d.from) ? ` from ${roleOf(d.from)}` : ''}${role ? ` to ${role}` : ''}`;
    case 'project.member_invite_resent':
      return `Sent ${who} a new invite`;
    case 'project.member_removed':
      return `Removed ${who} from the project`;
    case 'project.member_left':
      return 'Left the project';
    case 'campaign.launched':
      return `Started a test${str(d.code) ? ` (${d.code})` : ''}`;
    case 'campaign.killed':
      return `Stopped a test${str(d.code) ? ` (${d.code})` : ''}`;
    case 'campaign.rejudged':
      return 'Asked the judges to look at a test again';
    case 'finding.triaged':
      return `Changed a finding${str(d.code) ? ` (${d.code})` : ''}${str(d.status) ? ` to ${String(d.status).replace(/_/g, ' ')}` : ''}`;
    case 'judge.accuracy_started':
      return 'Started a judge accuracy check';
    default:
      return e.action;
  }
}

function Entry({
  e,
  compact = false,
  times = 1,
  firstAt,
}: {
  e: AuditEntry;
  compact?: boolean;
  /** How many identical events in a row this line stands for (newest shown). */
  times?: number;
  firstAt?: string;
}) {
  const area = e.action.split('.')[0];
  const Icon = e.action.startsWith('auth.password') ? KeyRound : (ICON[area] ?? ShieldAlert);
  const failed = e.action.endsWith('_failed');
  return (
    <li className="flex gap-3 px-4 py-3 sm:px-5">
      <span
        className={cn(
          'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border',
          failed ? 'border-crit/40 bg-crit/10 text-crit' : 'border-line bg-raised text-muted',
        )}
      >
        <Icon className="h-3.5 w-3.5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm">
          <span className="font-medium">{e.user?.name ?? 'Unknown user'}</span>{' '}
          <span className={failed ? 'text-crit' : 'text-fg/85'}>
            {describe(e).charAt(0).toLowerCase() + describe(e).slice(1)}
          </span>
        </p>
        <p className="mt-0.5 text-xs text-faint">
          <time dateTime={e.at} title={dateTime(e.at)}>
            {ago(e.at)}
          </time>
          {times > 1 && (
            <span title={firstAt ? `First of these ${ago(firstAt)}` : undefined}>
              {' '}
              · {times} times
            </span>
          )}
          {!compact && e.ip && <> · {e.ip.replace(/^::ffff:/, '')}</>}
          {!compact && <span className="font-mono"> · {e.action}</span>}
        </p>
      </div>
    </li>
  );
}

/** The latest few entries of the workspace log, for a dashboard. */
/** Folds back-to-back events by the same person and action into one line with a count. */
function groupRepeats(items: AuditEntry[]) {
  const out: { e: AuditEntry; times: number; firstAt: string }[] = [];
  for (const e of items) {
    const last = out.at(-1);
    if (
      last &&
      last.e.action === e.action &&
      last.e.user?.email === e.user?.email &&
      JSON.stringify(last.e.detail ?? {}) === JSON.stringify(e.detail ?? {})
    ) {
      last.times += 1;
      last.firstAt = e.at;
    } else out.push({ e, times: 1, firstAt: e.at });
  }
  return out;
}

export function RecentAudit({ limit = 5 }: { limit?: number }) {
  // A bigger page than shown, so there are still `limit` lines after repeats are folded.
  const { data, isLoading, isError } = useAuditLog('/audit', '', 1, 25);
  if (isLoading) return <RowsSkeleton rows={3} />;
  if (isError)
    return (
      <p className="px-4 py-4 text-sm text-muted sm:px-5">Couldn&apos;t load recent events.</p>
    );
  if (!data?.items.length)
    return <p className="px-4 py-4 text-sm text-muted sm:px-5">Nothing has happened yet.</p>;
  return (
    <ul className="divide-y divide-line">
      {groupRepeats(data.items)
        .slice(0, limit)
        .map(({ e, times, firstAt }) => (
          <Entry key={e.id} e={e} compact times={times} firstAt={firstAt} />
        ))}
    </ul>
  );
}

export function AuditList({ scope }: { scope: AuditLogScope }) {
  const pg = usePagination({ filters: ['action'] as const });
  const filter = pg.filters.action;
  const path = scope.kind === 'workspace' ? '/audit' : `/projects/${scope.projectId}/audit`;
  const log = useAuditLog(path, filter, pg.page, pg.pageSize);
  const entries = log.data?.items ?? [];
  const lastPage = log.data?.totalPages ?? 1;

  // A page past the end (old link, or rows filtered away) jumps to the last real page.
  useEffect(() => {
    if (log.data && !log.isPlaceholderData && pg.page > lastPage) pg.replacePage(lastPage);
  }, [log.data, log.isPlaceholderData, pg, lastPage]);

  return (
    <>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Show">
        {FILTERS[scope.kind].map((f) => (
          <button
            key={f.prefix}
            type="button"
            onClick={() => pg.setFilter('action', f.prefix)}
            aria-pressed={filter === f.prefix}
            className={cn(
              'rounded-full border px-3 py-1 text-sm transition-colors [@media(pointer:coarse)]:py-2',
              filter === f.prefix
                ? 'border-accent bg-accent/[0.12] font-medium text-accent'
                : 'border-line text-fg/85 hover:border-faint hover:text-fg',
            )}
          >
            {f.label}
          </button>
        ))}
      </div>
      <Card className={cn('transition-opacity', log.isPlaceholderData && 'opacity-60')}>
        {log.isLoading ? (
          <RowsSkeleton rows={8} />
        ) : log.isError ? (
          <p className="px-5 py-6 text-sm text-crit">Could not load the audit log.</p>
        ) : entries.length === 0 ? (
          <p className="px-5 py-6 text-sm text-muted">Nothing recorded here yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {entries.map((e) => (
              <Entry key={e.id} e={e} />
            ))}
          </ul>
        )}
      </Card>
      {log.data && <Pagination {...pg.bind(log.data)} noun="entries" />}
    </>
  );
}
