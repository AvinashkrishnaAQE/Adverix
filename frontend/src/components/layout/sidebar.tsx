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
  Settings2,
  ShieldAlert,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { useConfig } from '@/hooks/useApi';
import { cn } from '@/lib/utils';

const ICONS: Record<string, LucideIcon> = {
  setup: Settings2,
  home: LayoutDashboard,
  surface: Network,
  builder: Crosshair,
  live: Radio,
  findings: ShieldAlert,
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
  { label: 'Assure', keys: ['diff', 'gates', 'compliance'] },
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
                        active ? 'bg-raised font-medium text-fg' : 'text-muted hover:bg-raised/60 hover:text-fg',
                        locked && !active && 'text-faint',
                      )}
                    >
                      <Icon className={cn('h-4 w-4 shrink-0', active && !locked && 'text-accent')} />
                      <span className="flex-1 truncate">{s.label}</span>
                      {locked && (
                        <span className="flex items-center gap-1 text-[10px] text-faint">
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

/** Small-screen tab strip (the sidebar is hidden below md). */
export function MobileNav({ projectId }: { projectId: string }) {
  const pathname = usePathname();
  const { data: config } = useConfig();
  if (!config) return null;
  return (
    <div className="flex gap-1 overflow-x-auto border-b border-line px-3 py-2 md:hidden">
      {config.screens
        .filter((s) => s.stage <= config.enabledStage)
        .map((s) => {
          const href = `/p/${projectId}/${s.key}`;
          return (
            <Link
              key={s.key}
              href={href}
              className={cn('whitespace-nowrap rounded-md px-2.5 py-1 text-xs', pathname.startsWith(href) ? 'bg-raised text-fg' : 'text-muted')}
            >
              {s.label}
            </Link>
          );
        })}
    </div>
  );
}
