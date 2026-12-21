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
import type { Role, User, WorkspaceOverview } from '@/lib/types';

import {
  needsAdmin,
  projectStatus,
  QUIET_DAYS,
  STATUS_HINT,
  STATUS_LABEL,
  STATUS_TONE,
} from './project-status';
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
    if (p.members.red_team_admin === 0)
      out.push({
        key: `${p.id}-admin`,
        tone: 'crit',
        icon: UserRoundX,
        title: `${p.name} has no Red team admin`,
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
  for (const a of data.people.idleRedTeamAdmins)
    out.push({
      key: `${a.id}-idle`,
      tone: 'info',
      icon: FolderX,
      title: `${a.name} hasn't started a project yet`,
      body: "They're a Red team admin but aren't on any active project.",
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
            Every project has a Red team admin, nobody is stuck on an invite, and projects are being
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

const LOOK_LIMIT = 5;

/** The projects worth a look (no Red team admin, quiet, never tested), most urgent first. */
function ProjectsToLook({ data }: { data: WorkspaceOverview }) {
  const live = data.projects.list.filter((p) => !p.archivedAt);
  const urgency = (p: ProjectRow) =>
    needsAdmin(p) ? 0 : { quiet: 1, never: 2, active: 9, archived: 9 }[projectStatus(p)];
  const look = live.filter((p) => urgency(p) < 9).sort((a, b) => urgency(a) - urgency(b));
  if (!live.length)
    return (
      <Card className="px-5 py-6 text-sm text-muted">
        No projects yet. They appear as soon as a Red team admin creates one.
      </Card>
    );
  if (!look.length)
    return (
      <Card className="flex items-center gap-3 px-4 py-4 text-sm sm:px-5">
        <CircleCheck className="h-5 w-5 shrink-0 text-ok" aria-hidden />
        <span>
          <span className="font-medium">
            {live.length === 1
              ? 'The active project was'
              : `All ${live.length} active projects were`}{' '}
            tested in the last {QUIET_DAYS} days.
          </span>{' '}
          <span className="text-muted">
            {live.length === 1 ? 'It has' : 'Each has'} a Red team admin.
          </span>
        </span>
      </Card>
    );
  return (
    <Card>
      <ul className="divide-y divide-line">
        {look.slice(0, LOOK_LIMIT).map((p) => {
          const status = projectStatus(p);
          return (
            <li
              key={p.id}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 sm:px-5"
            >
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{p.name}</span>
              {needsAdmin(p) && (
                <span className="rounded-full border border-crit/30 bg-crit/10 px-2 py-0.5 text-[11px] font-medium text-crit">
                  No Red team admin
                </span>
              )}
              <span
                title={STATUS_HINT[status]}
                className={cn(
                  'rounded-full border px-2 py-0.5 text-[11px] font-medium',
                  STATUS_TONE[status],
                )}
              >
                {STATUS_LABEL[status]}
              </span>
              <span className="w-full text-xs text-muted sm:w-36 sm:text-right">
                {p.lastTestAt ? `Last test ${ago(p.lastTestAt)}` : `Created ${ago(p.createdAt)}`}
              </span>
            </li>
          );
        })}
      </ul>
      {look.length > LOOK_LIMIT && (
        <p className="border-t border-line px-4 py-2.5 text-xs text-muted sm:px-5">
          and {plural(look.length - LOOK_LIMIT, 'more project')} on the Projects page
        </p>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------- side cards

const ROLE_ORDER: Role[] = ['admin', 'red_team_admin', 'member'];
const ROLE_PLURAL: Record<Role, string> = {
  admin: 'Workspace admins',
  red_team_admin: 'Red team admins',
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
            You&apos;re a Workspace admin: you watch over the workspace and invite Red team admins.
          </p>
        </div>
        <Link href="/admin/users?add=1" className={cn(buttonVariants(), 'shrink-0')}>
          <UserPlus className="h-4 w-4" /> Invite a Red team admin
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
              title="Projects to look at"
              aside={
                <Link href="/projects" className="font-medium text-accent hover:underline">
                  See all projects
                </Link>
              }
            >
              <ProjectsToLook data={data} />
            </Section>
            <Section
              title="Recent events"
              aside={
                <Link href="/admin/audit" className="font-medium text-accent hover:underline">
                  Full log
                </Link>
              }
            >
              <Card>
                <RecentAudit limit={5} />
              </Card>
            </Section>
          </div>
          <aside className="space-y-5 lg:sticky lg:top-20 lg:self-start">
            <PeopleCard data={data} />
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
