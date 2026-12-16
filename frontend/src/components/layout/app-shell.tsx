'use client';

import {
  ChevronRight,
  FileText,
  FolderKanban,
  Gauge,
  Home,
  Lock,
  type LucideIcon,
  ScrollText,
  ShieldAlert,
  UserCog,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, type ReactNode } from 'react';

import { useMe } from '@/hooks/useApi';
import { cn } from '@/lib/utils';

import { Topbar } from './topbar';

type NavItem = { href: string; label: string; icon: LucideIcon; hint?: string };

const WORKSPACE: NavItem[] = [
  { href: '/home', label: 'Home', icon: Home },
  { href: '/projects', label: 'Projects', icon: FolderKanban },
];
const SOON: NavItem[] = [
  { href: '', label: 'All findings', icon: ShieldAlert, hint: 'Every project in one list' },
  { href: '', label: 'Reports', icon: FileText, hint: 'Every finished test in one list' },
];
const ADMIN: NavItem[] = [
  { href: '/admin/overview', label: 'Overview', icon: Gauge },
  { href: '/admin/users', label: 'People', icon: Users },
  { href: '/admin/audit', label: 'Audit log', icon: ScrollText },
];
const ACCOUNT: NavItem[] = [{ href: '/account', label: 'My account', icon: UserCog }];

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function Item({ item, pathname }: { item: NavItem; pathname: string }) {
  const Icon = item.icon;
  const active = isActive(pathname, item.href);
  return (
    <li>
      <Link
        href={item.href}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'group relative flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm font-medium transition-colors',
          active
            ? 'bg-accent/[0.14] font-semibold text-accent'
            : 'text-fg/85 hover:bg-accent/[0.08] hover:text-fg',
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
        <span className="flex-1 truncate">{item.label}</span>
      </Link>
    </li>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <div className="label-caps mb-1.5 px-2 text-muted">{label}</div>
      <ul className="space-y-0.5">{children}</ul>
    </div>
  );
}

/** Side menu for the workspace pages (Home, Projects, account and admin). */
function GlobalSidebar() {
  const pathname = usePathname();
  const { data: me } = useMe();
  return (
    <aside className="hidden w-60 shrink-0 border-r border-line md:block">
      <nav className="sticky top-14 space-y-5 px-3 py-5" aria-label="Workspace">
        <Group label="Workspace">
          {WORKSPACE.map((i) => (
            <Item key={i.href} item={i} pathname={pathname} />
          ))}
        </Group>
        {me?.role === 'admin' && (
          <Group label="Admin">
            {ADMIN.map((i) => (
              <Item key={i.href} item={i} pathname={pathname} />
            ))}
          </Group>
        )}
        <Group label="Account">
          {ACCOUNT.map((i) => (
            <Item key={i.href} item={i} pathname={pathname} />
          ))}
        </Group>
        <details className="group/soon border-t border-line pt-4">
          <summary className="flex cursor-pointer list-none items-center gap-2 rounded-md px-2 py-1 text-xs font-medium text-muted transition-colors hover:bg-accent/[0.08] hover:text-fg [&::-webkit-details-marker]:hidden">
            <Lock className="h-3.5 w-3.5" />
            <span className="flex-1">Coming soon ({SOON.length})</span>
            <ChevronRight className="h-3.5 w-3.5 transition-transform group-open/soon:rotate-90" />
          </summary>
          <ul className="mt-1.5 space-y-0.5">
            {SOON.map((i) => (
              <li
                key={i.label}
                title={i.hint}
                className="flex items-center gap-2.5 px-2 py-1.5 text-sm font-medium text-muted"
              >
                <i.icon className="h-4 w-4 shrink-0" />
                {i.label}
              </li>
            ))}
          </ul>
        </details>
      </nav>
    </aside>
  );
}

/** Phones: the same places as a tab strip under the top bar. */
function GlobalMobileNav() {
  const pathname = usePathname();
  const { data: me } = useMe();
  const strip = useRef<HTMLElement>(null);
  const items = [...WORKSPACE, ...(me?.role === 'admin' ? ADMIN : []), ...ACCOUNT];

  useEffect(() => {
    strip.current
      ?.querySelector<HTMLElement>('[aria-current="page"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [pathname, me]);

  return (
    <nav
      ref={strip}
      aria-label="Workspace"
      className="sticky top-14 z-10 flex gap-1 overflow-x-auto border-b border-line bg-bg/90 px-2 backdrop-blur [scrollbar-width:none] md:hidden [&::-webkit-scrollbar]:hidden"
    >
      {items.map((i) => {
        const active = isActive(pathname, i.href);
        return (
          <Link
            key={i.href}
            href={i.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'relative flex h-12 shrink-0 items-center gap-2 whitespace-nowrap px-3 text-sm font-medium transition-colors',
              active ? 'font-semibold text-accent' : 'text-fg/85 hover:text-fg',
            )}
          >
            <i.icon className={cn('h-4 w-4', active ? 'text-accent' : 'text-muted')} />
            {i.label}
            {active && (
              <span className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-accent" />
            )}
          </Link>
        );
      })}
    </nav>
  );
}

/** Top bar, side menu and content column shared by every workspace page. */
export function AppShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { data: me } = useMe();
  // A one-time password has to be replaced before the rest of the app opens.
  useEffect(() => {
    if (me?.mustChangePassword && pathname !== '/account') router.replace('/account');
  }, [me?.mustChangePassword, pathname, router]);

  return (
    <div className="min-h-screen">
      <Topbar />
      <GlobalMobileNav />
      <div className="flex">
        <GlobalSidebar />
        <main className="min-w-0 flex-1 px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-5 sm:px-5 sm:pt-6 lg:px-8">
          <div className="mx-auto max-w-[1200px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
