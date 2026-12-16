'use client';

import { ArrowRight, Check, ShieldCheck, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import { useProject } from '@/hooks/useApi';
import {
  PROJECT_ROLE_ABILITIES,
  PROJECT_ROLE_LABEL,
  PROJECT_ROLE_SUMMARY,
  withArticle,
} from '@/lib/roles';
import type { ProjectRole } from '@/lib/types';
import { cn } from '@/lib/utils';

/** Each role keeps one quiet colour so people learn to read it at a glance. */
export const ROLE_TONE: Record<ProjectRole, string> = {
  admin: 'border-accent/40 bg-accent/10 text-accent',
  tester: 'border-ok/40 bg-ok/10 text-ok',
  viewer: 'border-line bg-raised text-muted',
};

/** A small role chip for lists and cards. */
export function RoleTag({ role, className }: { role: ProjectRole; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[11px] font-medium',
        ROLE_TONE[role],
        className,
      )}
    >
      {PROJECT_ROLE_LABEL[role]}
    </span>
  );
}

/** What a role can and can't do, as two short lists. */
export function RoleAbilities({ role }: { role: ProjectRole }) {
  const { can, cannot } = PROJECT_ROLE_ABILITIES[role];
  return (
    <div className="space-y-3 text-sm">
      <ul className="space-y-1.5">
        {can.map((c) => (
          <li key={c} className="flex items-start gap-2">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-ok" aria-hidden />
            <span>{c}</span>
          </li>
        ))}
      </ul>
      {cannot.length > 0 && (
        <ul className="space-y-1.5 border-t border-line pt-3">
          {cannot.map((c) => (
            <li key={c} className="flex items-start gap-2 text-muted">
              <X className="mt-0.5 h-4 w-4 shrink-0 text-faint" aria-hidden />
              <span>
                <span className="sr-only">Can&apos;t: </span>
                {c}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * "You're a Tester": shown next to the project name on every project page. Opens a short panel
 * that says what this role can and can't do here, and who to ask for more.
 */
export function RoleBadge({ projectId }: { projectId: string }) {
  const { data } = useProject(projectId);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const project = data?.project;
  const role = project?.role;
  if (!project || !role) return null;
  const label = PROJECT_ROLE_LABEL[role];

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`Your role on this project: ${label}. What you can do`}
        className={cn(
          'flex h-8 w-8 items-center justify-center gap-1.5 rounded-full border text-xs font-medium transition-colors hover:brightness-110 sm:w-auto sm:px-2.5 [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:w-10 sm:[@media(pointer:coarse)]:w-auto',
          ROLE_TONE[role],
        )}
      >
        <ShieldCheck className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5" aria-hidden />
        <span className="hidden md:inline">You&apos;re {withArticle(label)}</span>
        <span className="hidden sm:inline md:hidden">{label}</span>
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="What you can do on this project"
          className="fixed inset-x-3 top-[3.75rem] z-30 rounded-lg border border-line bg-surface p-4 shadow-2xl sm:absolute sm:inset-x-auto sm:left-0 sm:top-10 sm:w-80"
        >
          <div className="text-sm font-semibold">
            You&apos;re {withArticle(label)} on {project.name}
          </div>
          <p className="mt-1 text-xs text-muted">{PROJECT_ROLE_SUMMARY[role]}</p>
          {project.roleViaWorkspace && (
            <p className="mt-2 rounded-md border border-accent/30 bg-accent/[0.06] px-2.5 py-1.5 text-xs">
              As a workspace admin you can open and manage every project.
            </p>
          )}
          <div className="mt-3">
            <RoleAbilities role={role} />
          </div>
          <Link
            href={`/p/${projectId}/people`}
            onClick={() => setOpen(false)}
            className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
          >
            See who&apos;s on this project <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}
    </div>
  );
}
