'use client';

import { Crosshair, Eye, Radio, Users, Wrench } from 'lucide-react';
import Link from 'next/link';

import { SeverityBadge } from '@/components/ui/badges';
import { buttonVariants } from '@/components/ui/button';
import type { useProjectOverviews } from '@/hooks/useApi';
import { ScoreTrend } from '@/components/charts/mini-charts';
import type { Project, ProjectPeople, Severity } from '@/lib/types';
import { ago, cn } from '@/lib/utils';
import { RoleTag } from '@/components/project/role-badge';
import { can, PROJECT_ROLE_LABEL } from '@/lib/roles';

const SEVERITIES: Severity[] = ['Critical', 'High', 'Medium', 'Low'];
const CONNECTION = {
  ok: ['Connected', 'bg-ok'],
  failed: ['Connection failed', 'bg-crit'],
  untested: ['Not tested', 'bg-faint'],
} as const;

function ScoreRing({ score }: { score: number | null }) {
  const c = 2 * Math.PI * 30;
  const tone =
    score === null
      ? 'stroke-line'
      : score >= 80
        ? 'stroke-ok'
        : score >= 50
          ? 'stroke-med'
          : 'stroke-crit';
  return (
    <div className="flex w-20 shrink-0 flex-col items-center gap-1">
      <div className="relative h-[72px] w-[72px]">
        <svg viewBox="0 0 72 72" className="h-full w-full -rotate-90" aria-hidden>
          <circle cx="36" cy="36" r="30" fill="none" strokeWidth="6" className="stroke-raised" />
          {score !== null && (
            <circle
              cx="36"
              cy="36"
              r="30"
              fill="none"
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={`${(c * score) / 100} ${c}`}
              className={tone}
            />
          )}
        </svg>
        <span className="absolute inset-0 grid place-items-center font-mono text-xl font-semibold tabular-nums">
          {score ?? '—'}
        </span>
      </div>
      <span className="text-center text-[11px] leading-tight text-faint">
        {score === null ? 'No score yet' : 'Resilience'}
      </span>
    </div>
  );
}

/** "1 Red team admin · 2 Red team testers" plus waiting invites, from the project's People. */
function TeamLine({ team, href }: { team: ProjectPeople | undefined; href: string }) {
  if (!team) return null;
  const people = team.members.filter((m) => m.isActive);
  const parts = (['red_team_admin', 'red_team_tester', 'red_team_viewer'] as const)
    .map((r) => [r, people.filter((m) => m.role === r).length] as const)
    .filter(([, n]) => n > 0)
    .map(([r, n]) => `${n} ${PROJECT_ROLE_LABEL[r]}${n === 1 ? '' : 's'}`);
  const waiting = people.filter((m) => m.invitePending).length;
  return (
    <Link
      href={href}
      className="flex items-center gap-1.5 hover:text-fg"
      title="Open this project's People"
    >
      <Users className="h-3.5 w-3.5" aria-hidden />
      {parts.join(' · ') || 'Nobody yet'}
      {waiting > 0 && (
        <span className="rounded-full border border-med/30 bg-med/10 px-1.5 text-[11px] font-medium text-med">
          {waiting} invite{waiting === 1 ? '' : 's'} waiting
        </span>
      )}
    </Link>
  );
}

export function ProjectRow({
  project,
  overview,
  team,
}: {
  project: Project;
  overview: ReturnType<typeof useProjectOverviews>[number];
  team?: ProjectPeople;
}) {
  const { readiness, scorecard, failed } = overview;
  const base = `/p/${project.id}`;
  const running = scorecard?.recent.find((c) => c.status === 'running' || c.status === 'queued');
  const [connLabel, connDot] = CONNECTION[project.connection.status];
  const open = project.openFindings ?? 0;
  const canWork = can(project, 'work');
  // Who to ask for more access or a fix: the project's own Red team admins (not you).
  const admins = (team?.members ?? [])
    .filter((m) => m.role === 'red_team_admin' && m.isActive && !m.invitePending)
    .map((m) => m.name);
  const ask = admins.length ? admins.join(' or ') : 'a Red team admin';
  // What still blocks a campaign, in the order Project Setup asks for it.
  const blocker =
    readiness && !readiness.ready
      ? !readiness.connectionOk
        ? 'Test the connection to the chatbot'
        : (readiness.authorisationProblem ?? 'Record authorisation')
      : null;

  return (
    <li className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-5 sm:flex-row sm:items-center sm:gap-6">
      <ScoreRing score={scorecard?.score ?? null} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="text-base font-semibold">
            <Link href={`${base}/home`} className="hover:text-accent">
              {project.name}
            </Link>
          </h2>
          <span className="rounded border border-line px-1.5 py-0.5 font-mono text-[11px] uppercase text-muted">
            {project.environment}
          </span>
          {project.role && <RoleTag role={project.role} className="ml-auto sm:ml-0" />}
        </div>
        {project.description && (
          <p className="mt-1 line-clamp-1 text-sm text-muted">{project.description}</p>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted">
          <span className="flex items-center gap-1.5">
            <span className={cn('h-2 w-2 rounded-full', connDot)} aria-hidden />
            {connLabel}
          </span>
          <span>
            {project.lastCampaignAt ? `Last run ${ago(project.lastCampaignAt)}` : 'Never run'}
          </span>
          {scorecard?.trend && <ScoreTrend points={scorecard.trend} />}
          <TeamLine team={team} href={`${base}/people`} />
          {open === 0 ? (
            <span>No open findings</span>
          ) : scorecard ? (
            <span className="flex flex-wrap items-center gap-1.5">
              {SEVERITIES.filter((s) => scorecard.open[s]).map((s) => (
                <span key={s} className="flex items-center gap-1">
                  <SeverityBadge severity={s} />
                  <span className="font-mono tabular-nums">{scorecard.open[s]}</span>
                </span>
              ))}
            </span>
          ) : (
            <span>{open} open findings</span>
          )}
        </div>
        {project.role !== 'red_team_admin' && admins.length > 0 && (
          <p className="mt-2 text-xs text-muted">
            Red team admin: <span className="text-fg">{admins.join(', ')}</span>
          </p>
        )}
        {canWork && blocker && <p className="mt-2 text-xs text-med">Next step: {blocker}</p>}
        {!canWork && (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-muted">
            <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden />
            You can look at results. Ask {ask} to make you a Red team tester to run tests.
          </p>
        )}
        {failed && (
          <p className="mt-2 text-xs text-crit">
            Some details did not load. Refresh the page to retry.
          </p>
        )}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Link href={`${base}/findings`} className={buttonVariants({ variant: 'ghost' })}>
          Findings
        </Link>
        <Link href={`${base}/home`} className={buttonVariants({ variant: 'secondary' })}>
          Open
        </Link>
        {running ? (
          <Link href={`${base}/live?c=${running.id}`} className={buttonVariants()}>
            <Radio className="h-4 w-4" /> Watch run
          </Link>
        ) : !can(project, 'work') ? null : readiness?.ready ? (
          <Link href={`${base}/builder`} className={buttonVariants()}>
            <Crosshair className="h-4 w-4" /> Launch attack
          </Link>
        ) : readiness ? (
          <Link href={`${base}/setup`} className={buttonVariants()}>
            <Wrench className="h-4 w-4" /> Finish setup
          </Link>
        ) : null}
      </div>
    </li>
  );
}
