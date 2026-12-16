import type { CSSProperties, ReactNode } from 'react';

import { cn } from '@/lib/utils';

/**
 * Page-shaped loading placeholders. Each page shows grey blocks where its real content will be,
 * with a soft shimmer (off under reduced motion), so a refresh keeps the page's layout instead of
 * flashing a spinner. Screen readers hear one "Loading" per placeholder.
 */

export function Bone({ className, style }: { className?: string; style?: CSSProperties }) {
  return <div aria-hidden style={style} className={cn('skeleton h-3 rounded', className)} />;
}

function Loading({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div role="status" aria-busy="true" className={className}>
      <span className="sr-only">Loading…</span>
      {children}
    </div>
  );
}

function Box({ className, children }: { className?: string; children?: ReactNode }) {
  return (
    <div className={cn('rounded-lg border border-line bg-surface', className)}>{children}</div>
  );
}

/** A card with a header (title + one line) and a body. */
function SkCard({ className, children }: { className?: string; children?: ReactNode }) {
  return (
    <Box className={className}>
      <div className="space-y-2 border-b border-line px-4 py-4 sm:px-5">
        <Bone className="h-3.5 w-40" />
        <Bone className="h-2.5 w-64 max-w-full" />
      </div>
      {children}
    </Box>
  );
}

function SkHeader({ action = true, lines = 1 }: { action?: boolean; lines?: number }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="w-full max-w-2xl space-y-2.5">
        <Bone className="h-7 w-56" />
        {Array.from({ length: lines }, (_, i) => (
          <Bone key={i} className={cn('h-3', i === lines - 1 ? 'w-2/3' : 'w-full')} />
        ))}
      </div>
      {action && <Bone className="h-9 w-32 rounded-md" />}
    </div>
  );
}

const ROW_WIDTHS = ['w-3/4', 'w-1/2', 'w-2/3', 'w-5/12', 'w-7/12', 'w-1/3'];

/** List rows: a mark, a title line with a sub line, and a short value on the right. */
function SkRows({ rows, mark = true }: { rows: number; mark?: boolean }) {
  return (
    <div className="divide-y divide-line">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-3.5 sm:px-5">
          {mark && <Bone className="h-5 w-5 shrink-0 rounded-full" />}
          <div className="min-w-0 flex-1 space-y-2">
            <Bone className={cn('h-3', ROW_WIDTHS[i % ROW_WIDTHS.length])} />
            <Bone className="h-2.5 w-1/4" />
          </div>
          <Bone className="h-3 w-16 shrink-0" />
        </div>
      ))}
    </div>
  );
}

/** A table: header row and rows of cells. The middle column is the wide one. */
function SkTable({ rows, cols = 6 }: { rows: number; cols?: number }) {
  const cell = (c: number, i: number) =>
    c === 2 ? ROW_WIDTHS[i % ROW_WIDTHS.length] : c === 0 ? 'w-12' : 'w-14';
  return (
    <Box className="overflow-hidden">
      <div className="flex items-center gap-4 border-b border-line px-5 py-3">
        {Array.from({ length: cols }, (_, c) => (
          <div key={c} className={cn(c === 2 ? 'flex-1' : 'shrink-0', c > 3 && 'hidden sm:block')}>
            <Bone className={cn('h-2.5', c === 2 ? 'w-20' : 'w-10')} />
          </div>
        ))}
      </div>
      <div className="divide-y divide-line">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-4 px-5 py-4">
            {Array.from({ length: cols }, (_, c) => (
              <div
                key={c}
                className={cn(c === 2 ? 'min-w-0 flex-1' : 'shrink-0', c > 3 && 'hidden sm:block')}
              >
                <Bone className={cn('h-3', cell(c, i))} />
              </div>
            ))}
          </div>
        ))}
      </div>
    </Box>
  );
}

/** Small number tiles: a caps label, a big value, a sub line. */
function SkTiles({ n, className }: { n: number; className?: string }) {
  return (
    <div className={cn('grid gap-4', className)}>
      {Array.from({ length: n }, (_, i) => (
        <Box key={i} className="space-y-2.5 px-4 py-4">
          <Bone className="h-2.5 w-20" />
          <Bone className="h-6 w-14" />
          <Bone className="h-2.5 w-28 max-w-full" />
        </Box>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ pages

export function ProjectsSkeleton() {
  return (
    <Loading className="space-y-6">
      <SkTiles n={4} className="grid-cols-2 lg:grid-cols-4" />
      <Box className="flex flex-wrap items-center gap-5 px-6 py-5">
        <Bone className="h-16 w-16 rounded-full" />
        <div className="min-w-0 flex-1 space-y-2.5">
          <Bone className="h-4 w-40" />
          <Bone className="h-3 w-full max-w-md" />
          <Bone className="h-2.5 w-48" />
        </div>
        <Bone className="h-9 w-36 rounded-md" />
      </Box>
      <div className="grid gap-4 lg:grid-cols-2">
        <SkCard>
          <SkRows rows={3} mark={false} />
        </SkCard>
        <SkCard>
          <SkRows rows={3} mark={false} />
        </SkCard>
      </div>
    </Loading>
  );
}

/** The scorecard part of the Command Center: release card and number tiles. */
export function ScorecardSkeleton() {
  return (
    <Loading className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
      <Box className="space-y-4 px-6 py-5">
        <Bone className="h-5 w-48" />
        <Bone className="h-3 w-full" />
        <Bone className="h-3 w-2/3" />
        <div className="flex items-center gap-5 border-t border-line pt-5">
          <Bone className="h-24 w-24 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2.5">
            <Bone className="h-3.5 w-44" />
            <Bone className="h-3 w-full" />
            <Bone className="h-3 w-3/4" />
          </div>
        </div>
      </Box>
      <SkTiles n={4} className="grid-cols-2" />
    </Loading>
  );
}

export function HomeSkeleton() {
  return (
    <Loading>
      <SkHeader />
      <div className="space-y-6">
        <SkCard>
          <div className="px-5 pb-2 pt-4">
            <Bone className="h-1.5 w-full rounded-full" />
          </div>
          <SkRows rows={4} />
        </SkCard>
        <SkTiles n={3} className="sm:grid-cols-3" />
        <ScorecardSkeleton />
      </div>
    </Loading>
  );
}

export function LiveSkeleton() {
  return (
    <Loading>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2.5">
          <Bone className="h-7 w-72 max-w-full" />
          <Bone className="h-3 w-80 max-w-full" />
        </div>
        <div className="flex gap-2">
          <Bone className="h-9 w-56 rounded-md" />
          <Bone className="h-9 w-28 rounded-md" />
        </div>
      </div>
      <div className="space-y-6">
        <Box className="space-y-5 px-5 py-5">
          <Bone className="h-1.5 w-full rounded-full" />
          <div className="grid grid-cols-2 gap-5 sm:grid-cols-5">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="space-y-2.5">
                <Bone className="h-2.5 w-20" />
                <Bone className="h-6 w-12" />
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2 border-t border-line pt-4">
            {Array.from({ length: 6 }, (_, i) => (
              <Bone key={i} className="h-7 w-20 rounded-md" />
            ))}
          </div>
        </Box>
        <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
          <SkCard>
            <SkRows rows={4} />
          </SkCard>
          <SkCard>
            <div className="px-5 py-4">
              <Bone className="h-3 w-24" />
            </div>
          </SkCard>
        </div>
        <SkTable rows={4} cols={7} />
      </div>
    </Loading>
  );
}

/** The findings table only (filters and header stay real). */
export function FindingsTableSkeleton() {
  return (
    <Loading>
      <SkTable rows={4} cols={8} />
    </Loading>
  );
}

export function FindingsSkeleton() {
  return (
    <Loading>
      <SkHeader lines={2} />
      <div className="mb-4 flex flex-wrap gap-2">
        <Bone className="h-9 w-40 rounded-md" />
        <Bone className="h-9 w-40 rounded-md" />
        <Bone className="h-9 w-64 rounded-md" />
      </div>
      <SkTable rows={4} cols={8} />
    </Loading>
  );
}

function Bubble({ right, lines }: { right?: boolean; lines: number }) {
  return (
    <div className={cn('flex gap-2.5', right && 'flex-row-reverse')}>
      <Bone className="h-6 w-6 shrink-0 rounded-full" />
      <div className="w-[75%] space-y-2 rounded-lg border border-line px-3 py-3">
        {Array.from({ length: lines }, (_, i) => (
          <Bone key={i} className={cn('h-3', i === lines - 1 ? 'w-1/2' : 'w-full')} />
        ))}
      </div>
    </div>
  );
}

export function FindingSkeleton() {
  return (
    <Loading>
      <Bone className="mb-5 h-3 w-20" />
      <div className="mb-6 space-y-3">
        <Bone className="h-3 w-40" />
        <Bone className="h-7 w-full max-w-3xl" />
        <Bone className="h-3 w-72 max-w-full" />
        <div className="flex gap-2 pt-2">
          <Bone className="h-9 w-48 rounded-md" />
          <Bone className="h-9 w-28 rounded-md" />
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <SkCard>
          <div className="space-y-4 px-5 py-5">
            <Bubble lines={3} />
            <Bubble right lines={4} />
            <Bubble lines={2} />
          </div>
        </SkCard>
        <div className="space-y-6">
          <SkCard>
            <div className="space-y-3 px-5 py-4">
              <Bone className="h-9 w-full rounded-md" />
              <div className="flex gap-2">
                <Bone className="h-8 w-20 rounded-md" />
                <Bone className="h-8 w-28 rounded-md" />
              </div>
            </div>
          </SkCard>
          <SkCard>
            <div className="space-y-2.5 px-5 py-4">
              <Bone className="h-5 w-56 rounded-md" />
              <Bone className="h-5 w-48 rounded-md" />
              <Bone className="h-5 w-52 rounded-md" />
            </div>
          </SkCard>
        </div>
      </div>
    </Loading>
  );
}

export function BuilderSkeleton() {
  return (
    <Loading>
      <SkHeader action={false} />
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <SkCard>
          <div className="grid gap-3 p-5 sm:grid-cols-2">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="space-y-2.5 rounded-lg border border-line px-4 py-4">
                <Bone className="h-4 w-1/2" />
                <Bone className="h-3 w-full" />
                <Bone className="h-2.5 w-20" />
              </div>
            ))}
          </div>
        </SkCard>
        <SkCard>
          <div className="space-y-3 px-5 py-4">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="flex gap-4">
                <Bone className="h-3 w-20 shrink-0" />
                <Bone className="h-3 flex-1" />
              </div>
            ))}
            <Bone className="mt-3 h-7 w-12" />
            <Bone className="h-9 w-full rounded-md" />
            <Bone className="h-9 w-full rounded-md" />
          </div>
        </SkCard>
      </div>
    </Loading>
  );
}

export function SetupSkeleton() {
  return (
    <Loading>
      <SkHeader action={false} lines={2} />
      <div className="grid gap-8 lg:grid-cols-[1fr_180px]">
        <SkCard>
          <div className="space-y-5 px-5 py-5">
            <Bone className="h-12 w-full rounded-md" />
            <Bone className="h-12 w-full rounded-md" />
            <div className="grid gap-6 border-t border-line pt-6 md:grid-cols-[220px_1fr]">
              <div className="space-y-2.5">
                <Bone className="h-4 w-36" />
                <Bone className="h-3 w-full" />
              </div>
              <div className="space-y-4">
                <Bone className="h-9 w-full rounded-md" />
                <Bone className="h-9 w-full rounded-md" />
                <Bone className="h-28 w-full rounded-md" />
              </div>
            </div>
          </div>
        </SkCard>
        <div className="hidden space-y-4 pt-4 lg:block">
          {['w-24', 'w-28', 'w-20', 'w-16'].map((w) => (
            <Bone key={w} className={cn('h-3', w)} />
          ))}
        </div>
      </div>
    </Loading>
  );
}

export function LibrarySkeleton() {
  return (
    <Loading>
      <SkHeader action={false} lines={2} />
      <div className="grid gap-6 lg:grid-cols-[1fr_260px]">
        <div className="space-y-4">
          <div className="flex gap-3">
            <Bone className="h-9 flex-1 rounded-md" />
            <Bone className="h-9 w-56 rounded-md" />
          </div>
          <Box>
            <SkRows rows={8} mark={false} />
          </Box>
        </div>
        <div className="space-y-6">
          <SkCard>
            <div className="space-y-2.5 px-5 py-4">
              <Bone className="h-3 w-full" />
              <Bone className="h-3 w-3/4" />
            </div>
          </SkCard>
          <SkCard>
            <div className="space-y-2.5 px-5 py-4">
              {Array.from({ length: 6 }, (_, i) => (
                <Bone key={i} className={cn('h-3', ROW_WIDTHS[i])} />
              ))}
            </div>
          </SkCard>
        </div>
      </div>
    </Loading>
  );
}

/** The accuracy status card on Judge Accuracy. */
export function AccuracySkeleton() {
  return (
    <Loading>
      <Box>
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line px-6 py-5">
          <div className="flex-1 space-y-2.5">
            <Bone className="h-5 w-44" />
            <Bone className="h-3 w-full max-w-lg" />
          </div>
          <Bone className="h-9 w-44 rounded-md" />
        </div>
        <div className="grid gap-6 px-6 py-5 md:grid-cols-2">
          <div className="space-y-2.5">
            <Bone className="h-3.5 w-32" />
            <Bone className="h-3 w-24" />
            <Bone className="h-3 w-28" />
          </div>
          <div className="space-y-2.5">
            <Bone className="h-3.5 w-40" />
            <Bone className="h-3 w-56" />
          </div>
        </div>
      </Box>
    </Loading>
  );
}

/** The conversation being labelled on Judge Accuracy. */
export function LabelSkeleton() {
  return (
    <Loading className="space-y-4 px-5 py-5">
      <Bone className="h-3 w-64" />
      <Bone className="h-10 w-full rounded-md" />
      <Bubble lines={2} />
      <Bubble right lines={3} />
    </Loading>
  );
}

export function JudgeSkeleton() {
  return (
    <Loading>
      <SkHeader action={false} lines={2} />
      <div className="space-y-6">
        <AccuracySkeleton />
        <SkCard>
          <LabelSkeleton />
        </SkCard>
      </div>
    </Loading>
  );
}

export function WhySkeleton() {
  return (
    <Loading>
      <SkHeader action={false} lines={3} />
      <div className="space-y-6">
        <SkCard>
          <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="space-y-2.5 rounded-lg border border-line px-4 py-4">
                <Bone className="h-4 w-24" />
                <Bone className="h-3 w-full" />
                <Bone className="h-3 w-2/3" />
              </div>
            ))}
          </div>
        </SkCard>
        <SkCard>
          <div className="space-y-4 p-5">
            {Array.from({ length: 3 }, (_, i) => (
              <div key={i} className="flex flex-wrap gap-2">
                <Bone className="h-6 w-16 rounded-full" />
                {Array.from({ length: 5 }, (_, j) => (
                  <Bone key={j} className="h-6 w-28 rounded-md" />
                ))}
              </div>
            ))}
          </div>
        </SkCard>
      </div>
    </Loading>
  );
}

/** Rows inside an existing card, e.g. a list that is still loading. */
export function RowsSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <Loading>
      <SkRows rows={rows} mark={false} />
    </Loading>
  );
}

/** The project sidebar while the screen list loads. */
export function NavSkeleton() {
  return (
    <Loading className="space-y-6 px-5 py-6">
      {[3, 3, 1, 2].map((n, g) => (
        <div key={g} className="space-y-3">
          <Bone className="h-2.5 w-16" />
          {Array.from({ length: n }, (_, i) => (
            <div key={i} className="flex items-center gap-2.5">
              <Bone className="h-4 w-4 rounded" />
              <Bone className={cn('h-3', ['w-32', 'w-24', 'w-28'][i % 3])} />
            </div>
          ))}
        </div>
      ))}
    </Loading>
  );
}

/** Any other page: a header and one card. */
export function PageSkeleton() {
  return (
    <Loading>
      <SkHeader action={false} />
      <SkCard>
        <SkRows rows={4} mark={false} />
      </SkCard>
    </Loading>
  );
}

const BY_SECTION: Record<string, () => JSX.Element> = {
  home: HomeSkeleton,
  live: LiveSkeleton,
  findings: FindingsSkeleton,
  builder: BuilderSkeleton,
  setup: SetupSkeleton,
  library: LibrarySkeleton,
  judge: JudgeSkeleton,
  why: WhySkeleton,
};

/** The skeleton of a project page, from its path (/p/<id>/<section>[/<item>]). */
export function ProjectPageSkeleton({ pathname }: { pathname: string }) {
  const [, , , section, item] = pathname.split('/');
  if (section === 'findings' && item) return <FindingSkeleton />;
  const Page = BY_SECTION[section] ?? PageSkeleton;
  return <Page />;
}

/** The printable report while it loads: a paper sheet with lines. */
export function ReportSkeleton() {
  return (
    <Loading className="mx-auto max-w-[820px] px-4 pb-16 pt-20">
      <div className="space-y-5 rounded border border-line bg-surface px-10 py-12 shadow-sm">
        <div className="flex justify-between">
          <Bone className="h-4 w-24" />
          <Bone className="h-5 w-28" />
        </div>
        <Bone className="h-7 w-2/3" />
        <Bone className="h-3 w-1/2" />
        <div className="space-y-2.5 pt-4">
          <Bone className="h-3 w-64" />
          <Bone className="h-3 w-56" />
        </div>
        <Bone className="mt-6 h-5 w-40" />
        <div className="space-y-2.5">
          {['w-full', 'w-11/12', 'w-full', 'w-2/3'].map((w, i) => (
            <Bone key={i} className={cn('h-3', w)} />
          ))}
        </div>
        <div className="space-y-3 pt-4">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="flex gap-4">
              <Bone className="h-5 w-6" />
              <Bone className="h-3 w-24" />
              <Bone className="h-3 flex-1" />
            </div>
          ))}
        </div>
      </div>
    </Loading>
  );
}

// ------------------------------------------------------------------ workspace pages

/** Workspace Home: greeting, attention items, projects and tests, side cards. */
export function HomeLandingSkeleton() {
  return (
    <Loading className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="w-full max-w-xl space-y-2.5">
          <Bone className="h-7 w-72 max-w-full" />
          <Bone className="h-3 w-full" />
        </div>
        <div className="flex gap-2">
          <Bone className="h-9 w-32 rounded-md" />
          <Bone className="h-9 w-28 rounded-md" />
        </div>
      </div>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-8">
          {[2, 2, 4].map((rows, i) => (
            <div key={i} className="space-y-2.5">
              <Bone className="h-3.5 w-36" />
              <Box>
                <SkRows rows={rows} mark={i === 1} />
              </Box>
            </div>
          ))}
        </div>
        <div className="space-y-5">
          <SkCard>
            <SkRows rows={2} />
          </SkCard>
          <SkCard>
            <SkRows rows={3} mark={false} />
          </SkCard>
        </div>
      </div>
    </Loading>
  );
}

/** My account: password form and a profile card. */
export function AccountSkeleton() {
  return (
    <Loading>
      <SkHeader action={false} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <SkCard>
          <div className="max-w-md space-y-5 px-4 py-5 sm:px-5">
            {[0, 1, 2].map((i) => (
              <div key={i} className="space-y-2">
                <Bone className="h-3 w-32" />
                <Bone className="h-9 w-full rounded-md" />
              </div>
            ))}
            <Bone className="h-9 w-40 rounded-md" />
          </div>
        </SkCard>
        <SkCard>
          <SkRows rows={3} mark={false} />
        </SkCard>
      </div>
    </Loading>
  );
}

/** People (workspace): header with the add button, then one row per person. */
export function UsersSkeleton() {
  return (
    <Loading>
      <SkHeader lines={2} />
      <Box>
        <SkRows rows={4} />
      </Box>
    </Loading>
  );
}

/** Audit log: filter chips and a long list. */
export function AuditSkeleton() {
  return (
    <Loading>
      <SkHeader action={false} />
      <div className="mb-5 flex flex-wrap gap-1.5">
        {[20, 16, 16, 18, 14, 18, 16].map((w, i) => (
          <Bone key={i} className="h-7 rounded-full" style={{ width: `${w * 4}px` }} />
        ))}
      </div>
      <Box>
        <SkRows rows={8} />
      </Box>
    </Loading>
  );
}
