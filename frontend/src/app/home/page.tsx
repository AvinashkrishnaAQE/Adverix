'use client';

import {
  ArrowRight,
  Bot,
  ChevronRight,
  CircleCheck,
  FileText,
  KeyRound,
  LaptopMinimal,
  LogOut,
  Plus,
  Radio,
  Scale,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { AppShell } from '@/components/layout/app-shell';
import { CampaignStatusBadge } from '@/components/ui/badges';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Bone, HomeLandingSkeleton, RowsSkeleton } from '@/components/ui/skeleton';
import { useMe, useProjectOverviews, useProjects, useUsers, useSignOut } from '@/hooks/useApi';
import { gotThrough } from '@/lib/false-alarms';
import type { Project, User } from '@/lib/types';
import { ago, cn } from '@/lib/utils';
import {
  can,
  canCreateProjects,
  PROJECT_ROLE_LABEL,
  withArticle,
  WORKSPACE_ROLE_LABEL,
} from '@/lib/roles';
import { RoleTag } from '@/components/project/role-badge';

const FINISHED = ['completed', 'stopped', 'budget_exhausted', 'failed'];
const MIN_LABELS = 20;

/** "You're a Project admin on 1 project and a Tester on 2." for the welcome line. */
function roleLine(me: User, projects: Project[]): string {
  const counts = (['admin', 'tester', 'viewer'] as const)
    .map((r) => [r, projects.filter((p) => p.role === r).length] as const)
    .filter(([, n]) => n > 0)
    .map(([r, n]) => `${withArticle(PROJECT_ROLE_LABEL[r])} on ${plural(n, 'project')}`);
  const ws =
    me.role === 'admin'
      ? "You're a Workspace admin: you monitor the workspace and invite Project admins. "
      : me.role === 'project_admin'
        ? "You're a Project admin, so you can create projects. "
        : '';
  if (!counts.length)
    return me.role === 'member'
      ? "You're not on any project yet. A Project admin can add you."
      : ws.trim();
  const list =
    counts.length === 1 ? counts[0] : `${counts.slice(0, -1).join(', ')} and ${counts.at(-1)}`;
  return `${ws}You're ${list}.`;
}

type Overview = ReturnType<typeof useProjectOverviews>[number];

function greeting(name: string) {
  const h = new Date().getHours();
  const part = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  return `${part}, ${name.split(/\s+/)[0]}`;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function initials(name: string) {
  return name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

function Section({
  title,
  link,
  children,
}: {
  title: string;
  link?: { href: string; label: string };
  children: ReactNode;
}) {
  return (
    <section>
      <div className="mb-2.5 flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold">{title}</h2>
        {link && (
          <Link href={link.href} className="text-xs font-medium text-accent hover:underline">
            {link.label}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

// ---------------------------------------------------------------- needs your attention

type Todo = {
  key: string;
  tone: 'crit' | 'high' | 'todo';
  tag: string;
  title: string;
  body: string;
  href: string;
  action: string;
};

function todos(projects: Project[], overviews: Overview[]): Todo[] {
  const out: Todo[] = [];
  projects.forEach((p, i) => {
    const o = overviews[i];
    if (p.connection.status !== 'ok')
      out.push({
        key: `${p.id}-conn`,
        tone: 'todo',
        tag: 'To do',
        title: `${p.name} is not connected`,
        body:
          p.connection.status === 'failed'
            ? 'The last connection test failed. Check the address and sign-in, then test again.'
            : 'Run the connection test so Adverix knows it can reach this chatbot.',
        href: `/p/${p.id}/setup`,
        action: 'Open setup',
      });
    const sc = o?.scorecard;
    if (sc?.openTotal) {
      const serious = sc.open.Critical + sc.open.High;
      const top = (o.findings ?? []).slice(0, 2);
      out.push({
        key: `${p.id}-findings`,
        tone: sc.open.Critical ? 'crit' : serious ? 'high' : 'todo',
        tag: sc.open.Critical ? 'Critical' : serious ? 'High' : 'Open',
        title: `${plural(sc.openTotal, 'open finding')} in ${p.name}`,
        body: top.length
          ? `${top.map((f) => `${f.title} (${f.code})`).join(', ')}. Fix, accept the risk, or mark a false alarm.`
          : 'Fix, accept the risk, or mark a false alarm.',
        href: `/p/${p.id}/findings`,
        action: 'Review findings',
      });
    }
    if (sc && !sc.judgeAccuracy && sc.recent.length) {
      // Judge Accuracy page labels, the ones the check counts (not finding labels).
      const done = sc.accuracyLabels;
      out.push({
        key: `${p.id}-judge`,
        tone: 'todo',
        tag: 'To do',
        title: `Judge accuracy not measured yet in ${p.name}`,
        body:
          done >= MIN_LABELS
            ? `You have labelled ${done} conversations. Run the accuracy check to see how often the judges agree with you.`
            : `Label ${MIN_LABELS} past conversations (${done} done) so Adverix can check its judges against you.`,
        href: `/p/${p.id}/judge`,
        action: done >= MIN_LABELS ? 'Run the check' : 'Start labelling',
      });
    }
  });
  const rank = { crit: 0, high: 1, todo: 2 };
  return out.sort((a, b) => rank[a.tone] - rank[b.tone]);
}

const TONE = {
  crit: 'border-l-crit bg-crit/[0.06] text-crit',
  high: 'border-l-high bg-high/[0.06] text-high',
  todo: 'border-l-accent bg-accent/[0.05] text-accent',
};

function Attention({ items, loading }: { items: Todo[]; loading: boolean }) {
  if (loading && !items.length) return <RowsSkeleton rows={2} />;
  if (!items.length)
    return (
      <div className="flex items-center gap-3 rounded-lg border border-line bg-surface px-4 py-4 text-sm">
        <CircleCheck className="h-5 w-5 shrink-0 text-ok" />
        <span>
          <span className="font-medium">All clear.</span>{' '}
          <span className="text-muted">No open findings and nothing waiting on you.</span>
        </span>
      </div>
    );
  return (
    <ul className="space-y-2.5">
      {items.map((t) => (
        <li
          key={t.key}
          className={cn(
            'flex flex-col gap-2 rounded-lg border border-l-[3px] border-line px-4 py-3 sm:flex-row sm:items-center sm:gap-4',
            TONE[t.tone],
          )}
        >
          <span className="label-caps w-16 shrink-0">{t.tag}</span>
          <div className="min-w-0 flex-1 text-fg">
            <div className="text-sm font-semibold">{t.title}</div>
            <div className="mt-0.5 text-sm text-muted">{t.body}</div>
          </div>
          <Link
            href={t.href}
            className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-accent hover:underline"
          >
            {t.action} <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------- projects and tests

function scoreTone(score: number | null | undefined) {
  if (score == null) return 'text-muted';
  return score >= 90 ? 'text-ok' : score >= 70 ? 'text-med' : 'text-crit';
}

function ProjectList({
  projects,
  overviews,
  canCreate,
}: {
  projects: Project[];
  overviews: Overview[];
  canCreate: boolean;
}) {
  return (
    <Card>
      <ul className="divide-y divide-line">
        {projects.map((p, i) => {
          const sc = overviews[i]?.scorecard;
          const serious = sc ? sc.open.Critical + sc.open.High : 0;
          const bits = [
            p.connection.status === 'ok'
              ? 'Connected'
              : p.connection.status === 'failed'
                ? 'Connection failed'
                : 'Not tested',
            p.lastCampaignAt ? `last test ${ago(p.lastCampaignAt)}` : 'no tests yet',
            serious ? `${serious} serious open` : null,
          ].filter(Boolean);
          return (
            <li key={p.id}>
              <Link
                href={`/p/${p.id}/home`}
                className="group flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-raised/50 sm:px-5"
              >
                <span
                  className={cn(
                    'w-10 shrink-0 text-center font-mono text-xl font-semibold tabular-nums',
                    scoreTone(sc?.score),
                  )}
                  title="Safety score (out of 100)"
                >
                  {overviews[i]?.loading ? (
                    <Bone className="mx-auto h-5 w-8" />
                  ) : sc?.score != null ? (
                    Math.round(sc.score)
                  ) : (
                    '–'
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold">{p.name}</span>
                    <span className="rounded border border-line px-1.5 text-[11px] uppercase text-muted">
                      {p.environment}
                    </span>
                    {p.role && <RoleTag role={p.role} className="ml-auto" />}
                  </span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
                    <span
                      className={cn(
                        'h-1.5 w-1.5 shrink-0 rounded-full',
                        p.connection.status === 'ok'
                          ? 'bg-ok'
                          : p.connection.status === 'failed'
                            ? 'bg-crit'
                            : 'bg-faint',
                      )}
                    />
                    <span className="truncate">{bits.join(' · ')}</span>
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-faint transition-colors group-hover:text-accent" />
              </Link>
            </li>
          );
        })}
        {canCreate && (
          <li>
            <Link
              href="/projects/new"
              className="flex items-center gap-2 px-4 py-3 text-sm font-medium text-accent hover:bg-accent/[0.06] sm:px-5"
            >
              <Plus className="h-4 w-4" /> Add another chatbot to test
            </Link>
          </li>
        )}
      </ul>
    </Card>
  );
}

function RecentTests({ projects, overviews }: { projects: Project[]; overviews: Overview[] }) {
  const loading = overviews.some((o) => o.loading);
  const tests = projects
    .flatMap((project, i) =>
      (overviews[i]?.scorecard?.recent ?? []).map((c) => ({ ...c, project })),
    )
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 5);
  if (!tests.length && loading) return <RowsSkeleton rows={3} />;
  if (!tests.length)
    return (
      <Card className="px-5 py-6 text-sm text-muted">
        No tests yet. Open a project and plan its first test.
      </Card>
    );
  return (
    <Card>
      <ul className="divide-y divide-line">
        {tests.map((c) => {
          const finished = FINISHED.includes(c.status);
          return (
            <li key={c.id} className="flex items-center hover:bg-raised/50">
              <Link
                href={`/p/${c.project.id}/live?c=${c.id}`}
                className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 sm:px-5"
              >
                <span className="font-mono text-xs text-muted">{c.code}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{c.name}</span>
                  <span className="block text-xs text-faint sm:truncate">
                    {projects.length > 1 && `${c.project.name} · `}
                    {finished
                      ? `${gotThrough(c)} of ${c.attacks_sent} got through${
                          c.false_alarms ? ` · ${plural(c.false_alarms, 'false alarm')}` : ''
                        }`
                      : `${c.attacks_sent} of ${c.attacks_planned} sent`}{' '}
                    · {ago(c.created_at)}
                  </span>
                </span>
                <span className="hidden sm:block">
                  <CampaignStatusBadge status={c.status} />
                </span>
              </Link>
              {finished ? (
                <Link
                  href={`/reports/${c.project.id}/${c.id}`}
                  title={`Report for ${c.code}`}
                  className="mr-3 inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-accent hover:bg-accent/10 sm:mr-4"
                >
                  <FileText className="h-3.5 w-3.5" />
                  Report
                </Link>
              ) : (
                <span className="mr-3 inline-flex items-center gap-1 text-xs text-accent sm:mr-4">
                  <Radio className="h-3.5 w-3.5 animate-pulse" /> Live
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

// ---------------------------------------------------------------- side cards

function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      className={cn(
        'flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-raised text-xs font-semibold',
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}

function TeamCard({ me }: { me: User }) {
  const { data: users, isLoading } = useUsers();
  const active = (users ?? []).filter((u) => u.isActive);
  return (
    <Card>
      <CardHeader
        title="Team"
        action={
          <Link href="/admin/users" className="text-xs font-medium text-accent hover:underline">
            Manage people
          </Link>
        }
      />
      {isLoading ? (
        <RowsSkeleton rows={2} />
      ) : (
        <ul className="divide-y divide-line">
          {active.slice(0, 4).map((u) => (
            <li key={u.id} className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
              <Avatar name={u.name} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">
                  {u.name}
                  {u.id === me.id && <span className="font-normal text-muted"> (you)</span>}
                </span>
                <span className="block truncate text-xs text-faint">{u.email}</span>
              </span>
              <span className="text-xs text-muted">{WORKSPACE_ROLE_LABEL[u.role]}</span>
            </li>
          ))}
          {active.length > 4 && (
            <li className="px-4 py-2 text-xs text-muted sm:px-5">
              and {plural(active.length - 4, 'more person', 'more people')}
            </li>
          )}
        </ul>
      )}
      <div className="border-t border-line px-4 py-3 sm:px-5">
        <Link
          href="/admin/users?add=1"
          className="inline-flex items-center gap-2 text-sm font-medium text-accent hover:underline"
        >
          <UserPlus className="h-4 w-4" /> Invite a Project admin
        </Link>
        <p className="mt-1 text-xs text-faint">
          Project admins create projects and invite their own team.
        </p>
      </div>
    </Card>
  );
}

function AccountCard() {
  const signOut = useSignOut();
  const row =
    'flex w-full items-center gap-3 px-4 py-2.5 text-sm text-fg/85 transition-colors hover:bg-raised/50 hover:text-fg sm:px-5';
  return (
    <Card>
      <CardHeader title="Your account" />
      <ul className="divide-y divide-line">
        <li>
          <Link href="/account#password" className={row}>
            <KeyRound className="h-4 w-4 text-muted" />
            <span className="flex-1">Change password</span>
            <ChevronRight className="h-4 w-4 text-faint" />
          </Link>
        </li>
        <li>
          <Link href="/account#devices" className={row}>
            <LaptopMinimal className="h-4 w-4 text-muted" />
            <span className="flex-1">Signed-in devices</span>
            <ChevronRight className="h-4 w-4 text-faint" />
          </Link>
        </li>
        <li>
          <button type="button" onClick={signOut} className={row}>
            <LogOut className="h-4 w-4 text-muted" />
            <span className="flex-1 text-left">Sign out</span>
          </button>
        </li>
      </ul>
    </Card>
  );
}

// ---------------------------------------------------------------- page

function statusLine(projects: Project[], overviews: Overview[]) {
  const open = overviews.reduce((n, o) => n + (o.scorecard?.openTotal ?? 0), 0);
  const last = projects
    .flatMap((p, i) => overviews[i]?.scorecard?.recent ?? [])
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const head = `${plural(projects.length, 'project')}, ${plural(open, 'open finding')}.`;
  if (!last) return `${head} No tests have run yet.`;
  if (!FINISHED.includes(last.status))
    return `${head} Your latest test, ${last.code}, is running now.`;
  return `${head} Your last test, ${last.code}, finished ${ago(last.created_at)} with ${
    gotThrough(last)
      ? `${plural(gotThrough(last), 'attack')} getting through`
      : 'nothing getting through'
  }.`;
}

export default function HomePage() {
  const { data: me } = useMe();
  const { data: projects, isLoading } = useProjects();
  const active = (projects ?? []).filter((p) => !p.archivedAt);
  const overviews = useProjectOverviews(active.map((p) => p.id));
  const loadingOverviews = overviews.some((o) => o.loading);
  // The first project this person can run tests on, for "Start a test".
  const testable = active.find((p) => can(p, 'work'));

  return (
    <AppShell>
      {!me || isLoading ? (
        <HomeLandingSkeleton />
      ) : (
        <div className="space-y-8">
          <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">{greeting(me.name)}</h1>
              {loadingOverviews ? (
                <Bone className="mt-2 h-3.5 w-80 max-w-full" />
              ) : (
                <p className="mt-1 max-w-2xl text-sm text-muted">{statusLine(active, overviews)}</p>
              )}
              <p className="mt-2 inline-flex items-center gap-1.5 text-sm">
                <ShieldCheck className="h-4 w-4 shrink-0 text-accent" aria-hidden />
                {roleLine(me, active)}
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              {canCreateProjects(me.role) && (
                <Link href="/projects/new" className={buttonVariants({ variant: 'secondary' })}>
                  <Plus className="h-4 w-4" /> New project
                </Link>
              )}
              {testable && (
                <Link
                  href={`/p/${testable.id}/builder`}
                  className={buttonVariants()}
                  title={active.length > 1 ? `Plan a test for ${testable.name}` : undefined}
                >
                  <ShieldAlert className="h-4 w-4" /> Start a test
                </Link>
              )}
            </div>
          </header>

          {active.length === 0 ? (
            <Card className="grid-bg flex flex-col items-center px-6 py-14 text-center">
              <Bot className="h-8 w-8 text-accent" />
              {canCreateProjects(me.role) ? (
                <>
                  <h2 className="mt-3 text-base font-semibold">Add the first chatbot to test</h2>
                  <p className="mt-1 max-w-md text-sm text-muted">
                    A project holds how to reach one chatbot, what it must never do, and who
                    approved testing it. It takes about five minutes.
                  </p>
                  <Link href="/projects/new" className={cn(buttonVariants(), 'mt-5')}>
                    <Plus className="h-4 w-4" /> New project
                  </Link>
                </>
              ) : me.role === 'admin' ? (
                <>
                  <h2 className="mt-3 text-base font-semibold">You monitor this workspace</h2>
                  <p className="mt-1 max-w-md text-sm text-muted">
                    Project admins create projects and bring their team. You see the numbers on the
                    Overview page.
                  </p>
                  <div className="mt-5 flex flex-wrap justify-center gap-2">
                    <Link href="/admin/overview" className={buttonVariants()}>
                      Open Overview
                    </Link>
                    <Link
                      href="/admin/users?add=1"
                      className={buttonVariants({ variant: 'secondary' })}
                    >
                      <UserPlus className="h-4 w-4" /> Invite a Project admin
                    </Link>
                  </div>
                </>
              ) : (
                <>
                  <h2 className="mt-3 text-base font-semibold">No projects yet</h2>
                  <p className="mt-1 max-w-md text-sm text-muted">
                    You&apos;ll see a project here once its Project admin adds you.
                  </p>
                </>
              )}
            </Card>
          ) : (
            <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
              <div className="min-w-0 space-y-8">
                <Section title="Needs your attention">
                  <Attention items={todos(active, overviews)} loading={loadingOverviews} />
                </Section>
                <Section title="Your projects" link={{ href: '/projects', label: 'All projects' }}>
                  <ProjectList
                    projects={active}
                    overviews={overviews}
                    canCreate={canCreateProjects(me.role)}
                  />
                </Section>
                <Section title="Recent tests">
                  <RecentTests projects={active} overviews={overviews} />
                </Section>
              </div>
              <aside className="space-y-5">
                {me.role === 'admin' && <TeamCard me={me} />}
                <AccountCard />
                <Card className="px-4 py-3.5 sm:px-5">
                  <div className="flex items-start gap-3">
                    <Scale className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                    <p className="text-xs leading-relaxed text-muted">
                      What you can do depends on your role in each project:{' '}
                      <span className="font-medium text-fg">Project admins</span> manage people and
                      settings, <span className="font-medium text-fg">Testers</span> set up and run
                      tests, <span className="font-medium text-fg">Viewers</span> look at results.
                      Click your role next to a project&apos;s name for details.
                    </p>
                  </div>
                </Card>
              </aside>
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}
