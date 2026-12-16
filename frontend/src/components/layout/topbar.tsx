'use client';

import { ChevronsUpDown, Gauge, Home, LogOut, Moon, Sun, UserCog, Users } from 'lucide-react';
import Link from 'next/link';
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { flushSync } from 'react-dom';

import { Bone } from '@/components/ui/skeleton';
import { RoleBadge } from '@/components/project/role-badge';
import { useConfig, useMe, useProjects, useSignOut } from '@/hooks/useApi';
import { WORKSPACE_ROLE_LABEL } from '@/lib/roles';
import { useTheme } from '@/lib/store/theme';
import { cn } from '@/lib/utils';

import { Logo } from './logo';
import { SearchBox } from './search-box';

// How long the new theme takes to spread from the button across the page.
const THEME_REVEAL_MS = 700;

type ViewTransitionDoc = Document & {
  startViewTransition?: (cb: () => void) => { ready: Promise<void> };
};

/**
 * Same motion as myDiya AI: the new theme grows out of the button as a circle and the icon
 * turns in. Browsers without View Transitions, or reduced motion, switch instantly.
 */
export function ThemeToggle() {
  const { theme, toggle } = useTheme();
  const isDark = theme === 'dark';
  // Only a click animates the icon swap; a page load shows it still.
  const [clicked, setClicked] = useState(false);

  const handleClick = (e: ReactMouseEvent<HTMLButtonElement>) => {
    setClicked(true);
    const doc = document as ViewTransitionDoc;
    if (!doc.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      toggle();
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const radius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    );

    const transition = doc.startViewTransition(() => {
      // The DOM must hold the new theme before this callback returns,
      // so apply it here rather than waiting for ThemeSync's effect.
      flushSync(() => toggle());
      document.documentElement.classList.toggle('dark', !isDark);
    });

    transition.ready
      .then(() => {
        document.documentElement.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
          {
            duration: THEME_REVEAL_MS,
            easing: 'cubic-bezier(.65, 0, .35, 1)',
            pseudoElement: '::view-transition-new(root)',
          },
        );
      })
      .catch(() => {});
  };

  const Icon = isDark ? Sun : Moon;
  return (
    <button
      type="button"
      onClick={handleClick}
      className="flex h-8 w-8 items-center justify-center rounded-md text-muted hover:bg-raised hover:text-fg [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:w-10"
      aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      title={isDark ? 'Light theme' : 'Dark theme'}
    >
      <Icon key={theme} className={cn('h-4 w-4', clicked && 'theme-toggle-icon-in')} aria-hidden />
    </button>
  );
}

function useOutside(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) =>
      ref.current && !ref.current.contains(e.target as Node) && close();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, close]);
  return ref;
}

function ProjectSwitcher({ projectId }: { projectId: string }) {
  const { data: projects } = useProjects();
  const [open, setOpen] = useState(false);
  const ref = useOutside(open, () => setOpen(false));
  const current = projects?.find((p) => p.id === projectId);
  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex h-8 max-w-[40vw] items-center gap-2 rounded-md border border-line bg-surface px-2.5 text-sm hover:border-faint sm:max-w-[260px] [@media(pointer:coarse)]:h-10"
      >
        {current ? (
          <span className="truncate font-medium">{current.name}</span>
        ) : (
          <Bone className="h-3 w-24" />
        )}
        <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-faint" />
      </button>
      {open && (
        <div className="fixed inset-x-3 top-[3.75rem] z-30 max-h-[70vh] overflow-y-auto rounded-lg border border-line bg-surface p-1 shadow-2xl sm:absolute sm:inset-x-auto sm:left-0 sm:top-10 sm:w-72">
          {(projects ?? [])
            .filter((p) => !p.archivedAt)
            .map((p) => (
              <Link
                key={p.id}
                href={`/p/${p.id}/home`}
                onClick={() => setOpen(false)}
                className={cn(
                  'block truncate rounded-md px-3 py-2.5 text-sm hover:bg-raised sm:py-2',
                  p.id === projectId && 'text-accent',
                )}
              >
                {p.name}
              </Link>
            ))}
          <div className="my-1 border-t border-line" />
          <Link
            href="/projects"
            onClick={() => setOpen(false)}
            className="block rounded-md px-3 py-2.5 text-sm text-muted hover:bg-raised sm:py-2"
          >
            All projects
          </Link>
        </div>
      )}
    </div>
  );
}

function UserMenu() {
  const { data: me } = useMe();
  const [open, setOpen] = useState(false);
  const ref = useOutside(open, () => setOpen(false));
  const logout = useSignOut();
  const initials = (me?.name ?? '?')
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-raised text-xs font-semibold [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:w-10"
        aria-label="Account"
      >
        {me ? initials : <Bone className="h-3 w-3.5" />}
      </button>
      {open && (
        <div className="absolute right-0 top-10 z-30 w-60 rounded-lg border border-line bg-surface p-1 shadow-2xl">
          <div className="px-3 py-2">
            <div className="truncate text-sm font-medium">{me?.name}</div>
            <div className="truncate text-xs text-muted">{me?.email}</div>
            {me && (
              <div className="mt-1 text-[12px] uppercase tracking-wider text-faint">
                {WORKSPACE_ROLE_LABEL[me.role]}
              </div>
            )}
          </div>
          <div className="my-1 border-t border-line" />
          {[
            { href: '/home', label: 'Home', icon: Home },
            { href: '/account', label: 'My account', icon: UserCog },
            ...(me?.role === 'admin'
              ? [
                  { href: '/admin/overview', label: 'Workspace overview', icon: Gauge },
                  { href: '/admin/users', label: 'People', icon: Users },
                ]
              : []),
          ].map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 rounded-md px-3 py-2 text-sm text-fg/85 hover:bg-raised hover:text-fg"
            >
              <Icon className="h-4 w-4 text-muted" /> {label}
            </Link>
          ))}
          <div className="my-1 border-t border-line" />
          <button
            onClick={logout}
            className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-muted hover:bg-raised hover:text-fg"
          >
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}

export function Topbar({ projectId, left }: { projectId?: string; left?: ReactNode }) {
  const { data: config } = useConfig();
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-line bg-bg/85 px-3 backdrop-blur sm:gap-3 sm:px-4">
      <Link href="/home" className="shrink-0" aria-label="Home">
        {/* Inside a project, phones show the mark only so the project switcher has room. */}
        <Logo withWord={!projectId} className={projectId ? 'sm:hidden' : undefined} />
        {projectId && <Logo className="hidden sm:inline-flex" />}
      </Link>
      {projectId && (
        <>
          <span className="hidden text-faint sm:inline">/</span>
          <ProjectSwitcher projectId={projectId} />
          <RoleBadge projectId={projectId} />
        </>
      )}
      {left}
      <div className="flex flex-1 justify-end sm:justify-center">
        <SearchBox />
      </div>
      <div className="flex items-center gap-2">
        <ThemeToggle />
        <UserMenu />
      </div>
    </header>
  );
}
