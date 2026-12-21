'use client';

import {
  BookOpen,
  ChevronRight,
  Crosshair,
  FileCheck2,
  GitCompareArrows,
  Info,
  LayoutDashboard,
  Lock,
  type LucideIcon,
  Network,
  Radio,
  Scale,
  ScrollText,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';

import { NavSkeleton } from '@/components/ui/skeleton';
import { useConfig, useProject } from '@/hooks/useApi';
import { can } from '@/lib/roles';
import { cn } from '@/lib/utils';

const ICONS: Record<string, LucideIcon> = {
  setup: Settings2,
  audit: ScrollText,
  people: Users,
  home: LayoutDashboard,
  surface: Network,
  builder: Crosshair,
  live: Radio,
  findings: ShieldAlert,
  judge: Scale,
  diff: GitCompareArrows,
  gates: ShieldCheck,
  compliance: FileCheck2,
  library: BookOpen,
  why: Info,
};

// Sidebar groups, in the order of the architecture document's screen list. Screens not switched on
// yet are taken out of their group and listed together under a collapsed "Coming soon".
const GROUPS: { label: string; keys: string[] }[] = [
  { label: 'Overview', keys: ['home', 'setup', 'people', 'audit', 'surface'] },
  { label: 'Attack', keys: ['builder', 'live', 'findings'] },
  { label: 'Assure', keys: ['judge', 'diff', 'gates', 'compliance'] },
  { label: 'Reference', keys: ['library', 'why'] },
];

/** Screens only some roles may open: a project's audit log is for its Red team admins. */
function useHidden(projectId: string) {
  const { data: pr } = useProject(projectId);
  return (key: string) => key === 'audit' && !can(pr?.project, 'manage');
}

export function Sidebar({ projectId }: { projectId: string }) {
  const pathname = usePathname();
  const { data: config } = useConfig();
  const hidden = useHidden(projectId);
  if (!config)
    return (
      <aside className="hidden w-60 shrink-0 border-r border-line md:block">
        <NavSkeleton />
      </aside>
    );
  const byKey = new Map(config.screens.map((s) => [s.key, s]));
  const isLocked = (key: string) => (byKey.get(key)?.stage ?? 0) > config.enabledStage;
  const soon = GROUPS.flatMap((g) => g.keys).filter((k) => byKey.has(k) && isLocked(k));
  const soonActive = soon.some((k) => pathname.startsWith(`/p/${projectId}/${k}`));

  const item = (key: string) => {
    const s = byKey.get(key)!;
    const Icon = ICONS[key] ?? Info;
    const locked = isLocked(key);
    const href = `/p/${projectId}/${key}`;
    const active = pathname === href || pathname.startsWith(`${href}/`);
    return (
      <li key={key}>
        <Link
          href={href}
          aria-current={active ? 'page' : undefined}
          title={locked ? `${s.label} arrives in ${config.stages[s.stage]}` : s.description}
          className={cn(
            'group relative flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm font-medium transition-colors',
            active
              ? 'bg-accent/[0.14] font-semibold text-accent'
              : 'text-fg/85 hover:bg-accent/[0.08] hover:text-fg',
            locked && !active && 'text-muted',
          )}
        >
          {active && (
            <span className="absolute inset-y-1.5 -left-3 w-[3px] rounded-r-full bg-accent" />
          )}
          <Icon
            className={cn(
              'h-4 w-4 shrink-0 transition-colors',
              active ? 'text-accent' : 'text-muted group-hover:text-accent',
            )}
          />
          <span className="flex-1 truncate">{s.label}</span>
          {locked && <span className="text-[11px] text-faint">{config.stages[s.stage]}</span>}
        </Link>
      </li>
    );
  };

  return (
    <aside className="hidden w-60 shrink-0 border-r border-line md:block">
      <nav className="sticky top-14 space-y-5 px-3 py-5">
        {GROUPS.map((g) => {
          const keys = g.keys.filter((k) => byKey.has(k) && !isLocked(k) && !hidden(k));
          if (!keys.length) return null;
          return (
            <div key={g.label}>
              <div className="label-caps mb-1.5 px-2 text-muted">{g.label}</div>
              <ul className="space-y-0.5">{keys.map(item)}</ul>
            </div>
          );
        })}
        {soon.length > 0 && (
          <details open={soonActive} className="group/soon border-t border-line pt-4">
            <summary className="flex cursor-pointer list-none items-center gap-2 rounded-md px-2 py-1 text-xs font-medium text-muted transition-colors hover:bg-accent/[0.08] hover:text-fg [&::-webkit-details-marker]:hidden">
              <Lock className="h-3.5 w-3.5" />
              <span className="flex-1">Coming soon ({soon.length})</span>
              <ChevronRight className="h-3.5 w-3.5 transition-transform group-open/soon:rotate-90" />
            </summary>
            <ul className="mt-1.5 space-y-0.5">{soon.map(item)}</ul>
          </details>
        )}
      </nav>
    </aside>
  );
}

/** Small-screen tab strip (the sidebar is hidden below md). Sticky under the top bar; the active tab scrolls into view. */
export function MobileNav({ projectId }: { projectId: string }) {
  const pathname = usePathname();
  const { data: config } = useConfig();
  const hidden = useHidden(projectId);
  const strip = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const active = strip.current?.querySelector<HTMLElement>('[aria-current="page"]');
    active?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [pathname, config]);

  if (!config) return <div className="h-12 border-b border-line md:hidden" />;
  return (
    <nav
      ref={strip}
      aria-label="Project sections"
      className="sticky top-14 z-10 flex gap-1 overflow-x-auto border-b border-line bg-bg/90 px-2 backdrop-blur [scrollbar-width:none] md:hidden [&::-webkit-scrollbar]:hidden"
    >
      {config.screens
        .filter((s) => s.stage <= config.enabledStage && !hidden(s.key))
        .map((s) => {
          const href = `/p/${projectId}/${s.key}`;
          const active = pathname === href || pathname.startsWith(`${href}/`);
          const Icon = ICONS[s.key] ?? Info;
          return (
            <Link
              key={s.key}
              href={href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'relative flex h-12 shrink-0 items-center gap-2 whitespace-nowrap px-3 text-sm font-medium transition-colors',
                active ? 'font-semibold text-accent' : 'text-fg/85 hover:text-fg',
              )}
            >
              <Icon className={cn('h-4 w-4', active ? 'text-accent' : 'text-muted')} />
              {s.label}
              {active && (
                <span className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-accent" />
              )}
            </Link>
          );
        })}
    </nav>
  );
}
