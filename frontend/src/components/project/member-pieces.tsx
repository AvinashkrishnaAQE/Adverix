'use client';

import { Check, Copy, MailCheck, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { RoleTag } from '@/components/project/role-badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PROJECT_ROLE_LABEL, PROJECT_ROLE_SUMMARY, withArticle } from '@/lib/roles';
import type { Project, ProjectRole, User } from '@/lib/types';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "You're a Red team tester on 1 project and a Red team viewer on 1", with what each of those roles can do. */
export function YourRoles({ projects }: { projects: Project[] }) {
  const counts = (['red_team_admin', 'red_team_tester', 'red_team_viewer'] as ProjectRole[])
    .map((r) => [r, projects.filter((p) => p.role === r).length] as const)
    .filter(([, n]) => n > 0);
  if (!counts.length) return null;
  const parts = counts.map(
    ([r, n]) => `${withArticle(PROJECT_ROLE_LABEL[r])} on ${plural(n, 'project')}`,
  );
  const line =
    parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
  return (
    <Card className="px-4 py-4 sm:px-5">
      <p className="flex items-start gap-2 text-sm font-medium">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden />
        You&apos;re {line}.
      </p>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {counts.map(([r]) => (
          <li key={r} className="flex items-center gap-2 text-sm text-muted">
            <RoleTag role={r} />
            {PROJECT_ROLE_SUMMARY[r]}
          </li>
        ))}
      </ul>
      {counts.some(([r]) => r === 'red_team_viewer') && (
        <p className="mt-3 text-xs text-faint">
          Want to run tests on a project where you&apos;re a Red team viewer? Ask its Red team
          admin, named on the project below, to make you a Red team tester.
        </p>
      )}
    </Card>
  );
}

/** For someone on no project yet: who adds them and what to send. */
export function NoProjectsYet({ me }: { me: User }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(me.email);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Could not copy. Select the email and copy it by hand.');
    }
  }
  return (
    <Card className="grid-bg px-6 py-12 text-center">
      <MailCheck className="mx-auto h-8 w-8 text-accent" aria-hidden />
      <h2 className="mt-3 text-base font-semibold">You&apos;re not on any project yet</h2>
      <p className="mx-auto mt-1 max-w-md text-sm text-muted">
        A Red team admin adds you to their project as a Red team tester (runs tests) or a Red team
        viewer (looks at results). Send them the email you sign in with:
      </p>
      <div className="mx-auto mt-4 flex w-fit max-w-full items-center gap-2 rounded-md border border-line bg-raised py-1 pl-3 pr-1">
        <span className="truncate text-sm">{me.email}</span>
        <Button variant="ghost" size="sm" onClick={copy} aria-label="Copy your email">
          {copied ? <Check className="h-3.5 w-3.5 text-ok" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      <p className="mx-auto mt-4 max-w-md text-xs text-faint">
        Once you&apos;re added, you get an email and the project shows up here.
      </p>
    </Card>
  );
}
