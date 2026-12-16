'use client';

import {
  CircleCheck,
  Clock,
  FolderX,
  Lock,
  Send,
  ShieldCheck,
  UserPlus,
  UserRoundX,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { toast } from 'sonner';

import { RecentAudit } from '@/components/audit/audit-list';
import { WeeklyBars } from '@/components/charts/mini-charts';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Bone, RowsSkeleton } from '@/components/ui/skeleton';
import { useResendInvite, useWorkspaceOverview } from '@/hooks/useApi';
import { errorMessage } from '@/lib/api';
import { PROJECT_ROLE_LABEL, withArticle, WORKSPACE_ROLE_LABEL } from '@/lib/roles';
import type { ProjectRole, Role, User, WorkspaceOverview } from '@/lib/types';
import { ago, cn, dateTime } from '@/lib/utils';

const DAY = 86_400_000;
const INVITE_STALE_DAYS = 3;
const INVITE_LINK_DAYS = 7;
const IDLE_DAYS = 30;
const NEW_PROJECT_GRACE_DAYS = 7;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const daysSince = (iso: string) => Math.floor((Date.now() - new Date(iso).getTime()) / DAY);

function greeting(name: string) {
  const h = new Date().getHours();
  const part = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  return `${part}, ${name.split(/\s+/)[0]}`;
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

type ProjectRow = WorkspaceOverview['projects']['list'][number];

// ---------------------------------------------------------------- needs attention

type Tone = 'crit' | 'warn' | 'info';
type Alert = {
  key: string;
  tone: Tone;
  icon: LucideIcon;
  title: string;
  body: string;
  action?: ReactNode;
};

const TONE: Record<Tone, string> = {
  crit: 'border-crit/30 bg-crit/10 text-crit',
  warn: 'border-med/30 bg-med/10 text-med',
  info: 'border-accent/30 bg-accent/10 text-accent',
};

function ResendButton({ id, name }: { id: string; name: string }) {
  const resend = useResendInvite();
  async function send() {
    try {
      const { invite } = await resend.mutateAsync(id);
      if (invite.emailed) {
        toast.success(`New invite sent to ${name}. The old link no longer works.`);
        return;
      }
      try {
        await navigator.clipboard.writeText(invite.link ?? '');
        toast.success(`Email is off, so the invite link was copied. Send it to ${name} yourself.`);
      } catch {
        toast.message('Email is off. Open People to copy the invite link.');
      }
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }
  return (
    <Button variant="secondary" size="sm" onClick={send} disabled={resend.isPending}>
      <Send className="h-3.5 w-3.5" /> {resend.isPending ? 'Sending…' : 'Resend invite'}
    </Button>
  );
}

function alerts(data: WorkspaceOverview): Alert[] {
  const out: Alert[] = [];
  const active = data.projects.list.filter((p) => !p.archivedAt);
  for (const p of active)
    if (p.members.admin === 0)
      out.push({
        key: `${p.id}-admin`,
        tone: 'crit',
        icon: UserRoundX,
        title: `${p.name} has no Project admin`,
        body: 'Nobody on it can manage its people or settings. If its admin was blocked, allow their access again.',
        action: (
          <Link
            href="/admin/users"
            className={buttonVariants({ variant: 'secondary', size: 'sm' })}
          >
            Open People
          </Link>
        ),
      });
  for (const w of data.people.waiting) {
    const days = daysSince(w.invitedAt);
    const expired = days >= INVITE_LINK_DAYS;
    out.push({
      key: `${w.id}-invite`,
      tone: days >= INVITE_STALE_DAYS ? 'warn' : 'info',
      icon: Clock,
      title: `${w.name} hasn't joined yet`,
      body: `Invited ${ago(w.invitedAt)} as ${withArticle(WORKSPACE_ROLE_LABEL[w.role])}. ${
        expired ? 'Their link has expired.' : `The link works for ${INVITE_LINK_DAYS} days.`
      }`,
      action: <ResendButton id={w.id} name={w.name} />,
    });
  }
  for (const a of data.people.idleProjectAdmins)
    out.push({
      key: `${a.id}-idle`,
      tone: 'info',
      icon: FolderX,
      title: `${a.name} hasn't started a project yet`,
      body: "They're a Project admin but aren't on any active project.",
    });
  for (const p of active) {
    const quiet = p.lastTestAt
      ? daysSince(p.lastTestAt) >= IDLE_DAYS
      : daysSince(p.createdAt) >= NEW_PROJECT_GRACE_DAYS;
    if (!quiet) continue;
    const ask = p.adminNames.length ? ` Ask ${p.adminNames.join(' or ')} how it's going.` : '';
    out.push({
      key: `${p.id}-quiet`,
      tone: 'warn',
      icon: Clock,
      title: p.lastTestAt
        ? `${p.name}: no test in ${daysSince(p.lastTestAt)} days`
        : `${p.name} has never been tested`,
      body: `${p.lastTestAt ? 'It may have stalled.' : `Created ${ago(p.createdAt)}.`}${ask}`,
    });
  }
  const rank: Record<Tone, number> = { crit: 0, warn: 1, info: 2 };
  return out.sort((a, b) => rank[a.tone] - rank[b.tone]);
}

function Attention({ items }: { items: Alert[] }) {
  if (!items.length)
    return (
      <Card className="flex items-center gap-3 px-4 py-4 text-sm sm:px-5">
        <CircleCheck className="h-5 w-5 shrink-0 text-ok" aria-hidden />
        <span>
          <span className="font-medium">All clear.</span>{' '}
          <span className="text-muted">
            Every project has a Project admin, nobody is stuck on an invite, and projects are being
            tested.
          </span>
        </span>
      </Card>
    );
  return (
    <Card>
      <ul className="divide-y divide-line">
        {items.map(({ key, tone, icon: Icon, title, body, action }) => (
          <li
            key={key}
            className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:gap-4 sm:px-5"
          >
            <span className="flex min-w-0 flex-1 items-start gap-3">
              <span
                className={cn(
                  'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border',
                  TONE[tone],
                )}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">{title}</span>
                <span className="mt-0.5 block text-sm text-muted">{body}</span>
              </span>
            </span>
            {action && <span className="shrink-0 pl-10 sm:pl-0">{action}</span>}
          </li>
        ))}
      </ul>
    </Card>
  );
}

// ---------------------------------------------------------------- projects table

/** "1 Project admin · 2 Testers · 1 Viewer" */
function membersLine(m: Record<ProjectRole, number>): string {
  const parts = (['admin', 'tester', 'viewer'] as const)
    .filter((r) => m[r] > 0)
    .map((r) => plural(m[r], PROJECT_ROLE_LABEL[r]));
  return parts.length ? parts.join(' · ') : 'Nobody';
}

const GRID =
  'lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,140px)_minmax(0,120px)]';

function ProjectLine({ p }: { p: ProjectRow }) {
  const total = p.members.admin + p.members.tester + p.members.viewer;
  return (
    <li
      className={cn(
        'grid gap-x-4 gap-y-1 px-4 py-3 sm:px-5 lg:items-center',
        GRID,
        p.archivedAt && 'opacity-60',
      )}
    >
      <span className="min-w-0">
        {p.youAreMember ? (
          <Link
            href={`/p/${p.id}/home`}
            className="block truncate text-sm font-semibold hover:text-accent"
          >
            {p.name}
          </Link>
        ) : (
          <span
            className="block truncate text-sm font-semibold"
            title="You're not on this project, so you can't open it"
          >
            {p.name}
          </span>
        )}
        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-faint">
          <span className="rounded border border-line px-1.5 uppercase text-muted">
            {p.environment}
          </span>
          {p.archivedAt && <span>Archived</span>}
          {!p.youAreMember && (
            <span className="inline-flex items-center gap-1">
              <Lock className="h-3 w-3" aria-hidden /> Not on this project
            </span>
          )}
        </span>
      </span>
      <span className="text-xs">
        <span className="font-medium">{plural(total, 'member')}</span>
        <span className="block text-muted">{membersLine(p.members)}</span>
      </span>
      <span className="min-w-0 text-xs">
        <span className="text-muted lg:hidden">Project admins: </span>
        <span className={cn('truncate', !p.adminNames.length && 'font-medium text-crit')}>
          {p.adminNames.length ? p.adminNames.join(', ') : 'None'}
        </span>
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

function Projects({ data }: { data: WorkspaceOverview }) {
  return (
    <Card>
      <div
        className={cn(
          'hidden gap-x-4 border-b border-line px-5 py-2 text-xs font-medium text-muted lg:grid',
          GRID,
        )}
      >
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
        <div className="px-5 py-8 text-center">
          <p className="text-sm font-medium">No projects yet</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted">
            Projects appear here as soon as a Project admin creates one. Invite one to get going.
          </p>
        </div>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------- side cards

const ROLE_ORDER: Role[] = ['admin', 'project_admin', 'member'];
const ROLE_PLURAL: Record<Role, string> = {
  admin: 'Workspace admins',
  project_admin: 'Project admins',
  member: 'Members',
};

function PeopleCard({ data }: { data: WorkspaceOverview }) {
  const p = data.people;
  const row = 'flex items-center justify-between gap-3 px-4 py-2 text-sm sm:px-5';
  return (
    <Card>
      <CardHeader
        title={`People · ${p.total}`}
        action={
          <Link href="/admin/users" className="text-xs font-medium text-accent hover:underline">
            Manage
          </Link>
        }
      />
      <ul className="py-1.5">
        {ROLE_ORDER.map((r) => (
          <li key={r} className={row}>
            <span>{ROLE_PLURAL[r]}</span>
            <span className="font-semibold tabular-nums">{p.byRole[r]}</span>
          </li>
        ))}
        <li className={cn(row, 'text-muted')}>
          <span>Invited, not joined yet</span>
          <span className={cn('tabular-nums', p.invited ? 'font-semibold text-med' : 'text-faint')}>
            {p.invited}
          </span>
        </li>
        <li className={cn(row, 'text-muted')}>
          <span>Blocked</span>
          <span className={cn('tabular-nums', p.blocked ? 'font-semibold text-fg' : 'text-faint')}>
            {p.blocked}
          </span>
        </li>
      </ul>
      <div className="border-t border-line px-4 pb-1 pt-3 sm:px-5">
        <h4 className="text-xs font-medium text-muted">Recently signed in</h4>
      </div>
      {p.recentSignIns.length ? (
        <ul className="pb-2">
          {p.recentSignIns.map((u) => (
            <li key={u.id} className="flex items-center gap-3 px-4 py-2 sm:px-5">
              <span
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line bg-raised text-[11px] font-semibold"
                aria-hidden
              >
                {initials(u.name)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{u.name}</span>
                <span className="block text-xs text-faint">{WORKSPACE_ROLE_LABEL[u.role]}</span>
              </span>
              <time
                dateTime={u.lastLoginAt}
                title={dateTime(u.lastLoginAt)}
                className="shrink-0 text-xs text-muted"
              >
                {ago(u.lastLoginAt)}
              </time>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 pb-4 text-sm text-muted sm:px-5">Nobody has signed in yet.</p>
      )}
    </Card>
  );
}

function EventsCard() {
  return (
    <Card>
      <CardHeader
        title="Recent events"
        action={
          <Link href="/admin/audit" className="text-xs font-medium text-accent hover:underline">
            Full log
          </Link>
        }
      />
      <RecentAudit limit={5} />
    </Card>
  );
}

// ---------------------------------------------------------------- page

function Section({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section>
      <div className="mb-2.5 flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold">{title}</h2>
        {aside && <span className="text-xs text-muted">{aside}</span>}
      </div>
      {children}
    </section>
  );
}

function summary(data: WorkspaceOverview): string {
  const weeks = data.activity.weeks;
  const thisWeek = weeks.at(-1)?.tests ?? 0;
  return `${plural(data.projects.active, 'active project')} and ${plural(
    data.people.total,
    'person',
    'people',
  )}. ${thisWeek ? `${plural(thisWeek, 'test')} started this week.` : 'No tests started this week.'}`;
}

function DashboardSkeleton() {
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-8">
        <RowsSkeleton rows={2} />
        <Bone className="h-44 w-full" />
        <RowsSkeleton rows={3} />
      </div>
      <div className="space-y-5">
        <Bone className="h-72 w-full" />
        <Bone className="h-56 w-full" />
      </div>
    </div>
  );
}

/**
 * The workspace admin's Home: what needs a nudge, how much testing is happening, who's here and
 * what changed. Numbers and names only; nothing from inside a project is shown.
 */
export function WorkspaceDashboard({ me }: { me: User }) {
  const { data, isLoading, isError } = useWorkspaceOverview(true);
  const weeks = data?.activity.weeks ?? [];
  const total12 = weeks.reduce((n, w) => n + w.tests, 0);

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{greeting(me.name)}</h1>
          {data ? (
            <p className="mt-1 max-w-2xl text-sm text-muted">{summary(data)}</p>
          ) : (
            <Bone className="mt-2 h-3.5 w-72 max-w-full" />
          )}
          <p className="mt-2 inline-flex items-center gap-1.5 text-sm">
            <ShieldCheck className="h-4 w-4 shrink-0 text-accent" aria-hidden />
            You&apos;re a Workspace admin: you watch over the workspace and invite Project admins.
          </p>
        </div>
        <Link href="/admin/users?add=1" className={cn(buttonVariants(), 'shrink-0')}>
          <UserPlus className="h-4 w-4" /> Invite a Project admin
        </Link>
      </header>

      {isLoading ? (
        <DashboardSkeleton />
      ) : isError || !data ? (
        <Card className="px-5 py-6 text-sm text-muted">
          Couldn&apos;t load the workspace numbers. Refresh the page to try again.
        </Card>
      ) : (
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0 space-y-8">
            <Section title="Needs your attention">
              <Attention items={alerts(data)} />
            </Section>
            <Section
              title="Testing activity"
              aside={`${plural(total12, 'test')} in the last 12 weeks`}
            >
              <Card className="px-4 pb-4 pt-6 sm:px-5">
                {total12 ? (
                  <WeeklyBars weeks={weeks} />
                ) : (
                  <p className="py-6 text-center text-sm text-muted">
                    No tests in the last 12 weeks. Each project&apos;s team runs its own tests.
                  </p>
                )}
                <p className="mt-3 text-xs text-faint">
                  How many tests were started each week, across all projects. Results stay with each
                  project&apos;s team.
                </p>
              </Card>
            </Section>
            <Section
              title="Projects"
              aside={`${data.projects.active} active · ${data.projects.archived} archived`}
            >
              <Projects data={data} />
            </Section>
          </div>
          <aside className="space-y-5">
            <PeopleCard data={data} />
            <EventsCard />
            <p className="flex items-start gap-2 px-1 text-xs leading-relaxed text-faint">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              You see numbers and names only. To work inside a project, ask one of its Project
              admins to add you.
            </p>
          </aside>
        </div>
      )}
    </div>
  );
}
