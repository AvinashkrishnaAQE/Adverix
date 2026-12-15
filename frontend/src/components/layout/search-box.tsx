'use client';

import { FolderKanban, Radio, Search, ShieldAlert, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { SeverityBadge } from '@/components/ui/badges';
import { Bone } from '@/components/ui/skeleton';
import { useSearch } from '@/hooks/useApi';
import { cn } from '@/lib/utils';

function useDebounced(value: string, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="py-1">
      <div className="label-caps px-3 pb-1 pt-1.5 text-faint">{title}</div>
      {children}
    </div>
  );
}

const row =
  'flex items-center gap-2.5 rounded-md px-3 py-2 text-sm outline-none hover:bg-raised focus-visible:bg-raised';

/**
 * Finds projects, findings and tests by name or code ("F-0003", "C-0004") in every project the
 * user can open. Press "/" anywhere to jump here. Phones get an icon that opens the box.
 */
export function SearchBox() {
  const pathname = usePathname();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [phoneOpen, setPhoneOpen] = useState(false);
  const term = useDebounced(q, 200);
  const { data, isFetching } = useSearch(term);
  const wrap = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  // Close on navigation.
  useEffect(() => {
    setOpen(false);
    setPhoneOpen(false);
    setQ('');
  }, [pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName);
      if (e.key === '/' && !typing) {
        e.preventDefault();
        if (window.matchMedia('(max-width: 639px)').matches) setPhoneOpen(true);
        input.current?.focus();
      }
      if (e.key === 'Escape') {
        setOpen(false);
        setPhoneOpen(false);
      }
    };
    const onDown = (e: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) {
        setOpen(false);
        setPhoneOpen(false);
      }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, []);

  useEffect(() => {
    if (phoneOpen) input.current?.focus();
  }, [phoneOpen]);

  const ready = term.trim().length >= 2;
  const total = data ? data.projects.length + data.findings.length + data.campaigns.length : 0;
  const showPanel = open && q.trim().length > 0;

  return (
    <div ref={wrap} className="relative flex-1 sm:max-w-sm">
      <button
        type="button"
        onClick={() => setPhoneOpen(true)}
        className="ml-auto flex h-10 w-10 items-center justify-center rounded-md text-muted hover:bg-raised hover:text-fg sm:hidden"
        aria-label="Search"
      >
        <Search className="h-4 w-4" />
      </button>
      <div
        className={cn(
          'items-center sm:relative sm:flex',
          phoneOpen
            ? 'fixed inset-x-0 top-0 z-40 flex h-14 gap-2 border-b border-line bg-bg px-3'
            : 'hidden',
        )}
      >
        <Search className="pointer-events-none absolute left-6 h-4 w-4 text-faint sm:left-2.5" />
        <input
          ref={input}
          type="search"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder="Search projects, findings, tests"
          aria-label="Search projects, findings and tests"
          className="h-10 w-full rounded-md border border-line bg-surface pl-9 pr-10 text-sm text-fg placeholder:text-faint transition-colors hover:border-faint/60 focus:border-accent focus:outline-none sm:h-8 [&::-webkit-search-cancel-button]:hidden"
        />
        <kbd className="pointer-events-none absolute right-2 hidden rounded border border-line px-1.5 font-mono text-[11px] text-faint sm:block">
          /
        </kbd>
        <button
          type="button"
          onClick={() => setPhoneOpen(false)}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-muted hover:bg-raised sm:hidden"
          aria-label="Close search"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {showPanel && (
        <div
          className={cn(
            'z-40 max-h-[70vh] overflow-y-auto rounded-lg border border-line bg-surface p-1 shadow-2xl',
            phoneOpen ? 'fixed inset-x-3 top-[3.75rem]' : 'absolute left-0 right-0 top-10',
          )}
        >
          {!ready ? (
            <p className="px-3 py-3 text-sm text-muted">Type at least 2 letters.</p>
          ) : !data || (isFetching && !total) ? (
            <div className="space-y-2 p-3">
              <Bone className="h-3 w-2/3" />
              <Bone className="h-3 w-1/2" />
              <Bone className="h-3 w-3/5" />
            </div>
          ) : total === 0 ? (
            <p className="px-3 py-3 text-sm text-muted">
              Nothing matches “{term.trim()}”. Try a name, or a code like F-0003 or C-0004.
            </p>
          ) : (
            <>
              {data.projects.length > 0 && (
                <Section title="Projects">
                  {data.projects.map((p) => (
                    <Link key={p.id} href={`/p/${p.id}/home`} className={row}>
                      <FolderKanban className="h-4 w-4 shrink-0 text-muted" />
                      <span className="flex-1 truncate">{p.name}</span>
                      <span className="text-[11px] uppercase text-faint">{p.environment}</span>
                    </Link>
                  ))}
                </Section>
              )}
              {data.findings.length > 0 && (
                <Section title="Findings">
                  {data.findings.map((f) => (
                    <Link key={f.id} href={`/p/${f.projectId}/findings/${f.id}`} className={row}>
                      <ShieldAlert className="h-4 w-4 shrink-0 text-muted" />
                      <span className="font-mono text-xs text-muted">{f.code}</span>
                      <span className="min-w-0 flex-1 truncate">{f.title}</span>
                      <SeverityBadge severity={f.severity} />
                    </Link>
                  ))}
                </Section>
              )}
              {data.campaigns.length > 0 && (
                <Section title="Tests">
                  {data.campaigns.map((c) => (
                    <Link key={c.id} href={`/p/${c.projectId}/live?c=${c.id}`} className={row}>
                      <Radio className="h-4 w-4 shrink-0 text-muted" />
                      <span className="font-mono text-xs text-muted">{c.code}</span>
                      <span className="min-w-0 flex-1 truncate">{c.name}</span>
                      <span className="hidden truncate text-xs text-faint sm:inline">
                        {c.projectName}
                      </span>
                    </Link>
                  ))}
                </Section>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
