'use client';

import {
  BookOpen,
  Crosshair,
  FileCheck2,
  GitCompareArrows,
  Info,
  LayoutDashboard,
  Lock,
  Network,
  Radio,
  Scale,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';

import { useConfig } from '@/hooks/useApi';
import { cn } from '@/lib/utils';

const ICONS: Record<string, LucideIcon> = {
  setup: Settings2,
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

// Sidebar groups, in the order of the architecture document's screen list.
const GROUPS: { label: string; keys: string[] }[] = [
  { label: 'Overview', keys: ['home', 'setup', 'surface'] },
  { label: 'Attack', keys: ['builder', 'live', 'findings'] },
  { label: 'Assure', keys: ['judge', 'diff', 'gates', 'compliance'] },
  { label: 'Reference', keys: ['library', 'why'] },
];

export function Sidebar({ projectId }: { projectId: string }) {
  const pathname = usePathname();
  const { data: config } = useConfig();
  if (!config) return <aside className="hidden w-60 shrink-0 border-r border-line md:block" />;
  const byKey = new Map(config.screens.map((s) => [s.key, s]));

  return (
    <aside className="hidden w-60 shrink-0 border-r border-line md:block">
      <nav className="sticky top-14 space-y-5 px-3 py-5">
        {GROUPS.map((g) => (
          <div key={g.label}>
            <div className="label-caps mb-1.5 px-2">{g.label}</div>
            <ul className="space-y-0.5">
              {g.keys.map((key) => {
                const s = byKey.get(key);
                if (!s) return null;
                const Icon = ICONS[key] ?? Info;
                const locked = s.stage > config.enabledStage;
                const href = `/p/${projectId}/${key}`;
                const active = pathname === href || pathname.startsWith(`${href}/`);
                return (
                  <li key={key}>
                    <Link
                      href={href}
                      title={locked ? `${s.label} arrives in ${config.stages[s.stage]}` : undefined}
                      className={cn(
                        'group flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm transition-colors',
                        active
                          ? 'bg-raised font-medium text-fg'
                          : 'text-muted hover:bg-raised/60 hover:text-fg',
                        locked && !active && 'text-faint',
                      )}
                    >
                      <Icon
                        className={cn('h-4 w-4 shrink-0', active && !locked && 'text-accent')}
                      />
                      <span className="flex-1 truncate">{s.label}</span>
                      {locked && (
                        <span className="flex items-center gap-1 text-[11px] text-faint">
                          <Lock className="h-3 w-3" />
                          {config.stages[s.stage]}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    </aside>
  );
}

/** Small-screen tab strip (the sidebar is hidden below md). Sticky under the top bar; the active tab scrolls into view. */
export function MobileNav({ projectId }: { projectId: string }) {
  const pathname = usePathname();
  const { data: config } = useConfig();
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
        .filter((s) => s.stage <= config.enabledStage)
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
                'relative flex h-12 shrink-0 items-center gap-2 whitespace-nowrap px-3 text-sm transition-colors',
                active ? 'font-medium text-fg' : 'text-muted',
              )}
            >
              <Icon className={cn('h-4 w-4', active && 'text-accent')} />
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
