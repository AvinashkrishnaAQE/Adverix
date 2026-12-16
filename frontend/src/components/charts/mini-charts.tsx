'use client';

import { CircleCheck, Minus, TrendingDown, TrendingUp } from 'lucide-react';

import type { Severity } from '@/lib/types';
import { cn } from '@/lib/utils';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

/** Rounds a top value up to a clean axis number (1, 2, 5, 10, 20, 50 ...). */
function niceMax(n: number): number {
  if (n <= 1) return 1;
  const step = 10 ** Math.floor(Math.log10(n));
  return [1, 2, 5, 10].map((m) => m * step).find((v) => v >= n) ?? 10 * step;
}

// ---------------------------------------------------------------- tests per week

/**
 * One column per week, oldest on the left. One series, so no legend; hover or focus a week for
 * its numbers, and a hidden table carries them for screen readers.
 */
export function WeeklyBars({
  weeks,
}: {
  weeks: { week: string; tests: number; projects: number }[];
}) {
  const top = niceMax(Math.max(...weeks.map((w) => w.tests)));
  const last = weeks.length - 1;
  const label = (i: number) => (i === last ? 'This week' : shortDate(weeks[i].week));
  return (
    <figure>
      <div className="relative h-32 pl-7">
        <span className="absolute left-0 top-0 -translate-y-1/2 text-[11px] tabular-nums text-faint">
          {top}
        </span>
        <span className="absolute bottom-0 left-0 translate-y-1/2 text-[11px] tabular-nums text-faint">
          0
        </span>
        <div className="absolute inset-x-0 left-7 top-0 border-t border-line" aria-hidden />
        <div
          className="relative flex h-full items-end gap-0.5 border-b border-line"
          aria-hidden="true"
        >
          {weeks.map((w, i) => (
            <div
              key={w.week}
              className="group relative flex h-full flex-1 items-end justify-center"
            >
              {w.tests > 0 && (
                <div
                  className={cn(
                    'w-full max-w-6 rounded-t transition-colors',
                    i === last ? 'bg-accent' : 'bg-accent/55 group-hover:bg-accent/80',
                  )}
                  style={{ height: `${(w.tests / top) * 100}%` }}
                />
              )}
              {i === last && w.tests > 0 && (
                <span
                  className="absolute text-[11px] font-semibold tabular-nums"
                  style={{ bottom: `calc(${(w.tests / top) * 100}% + 2px)` }}
                >
                  {w.tests}
                </span>
              )}
              <span className="pointer-events-none absolute bottom-full z-10 mb-1 hidden w-max rounded-md border border-line bg-raised px-2.5 py-1.5 text-xs shadow-lg shadow-black/30 group-hover:block">
                <span className="block font-medium">
                  {i === last ? 'This week' : `Week of ${shortDate(w.week)}`}
                </span>
                <span className="text-muted">
                  {plural(w.tests, 'test')}
                  {w.tests > 0 && ` across ${plural(w.projects, 'project')}`}
                </span>
              </span>
            </div>
          ))}
        </div>
      </div>
      <div className="mt-1.5 flex justify-between pl-7 text-[11px] text-faint" aria-hidden>
        <span>{label(0)}</span>
        <span>{label(Math.floor(last / 2))}</span>
        <span>{label(last)}</span>
      </div>
      <table className="sr-only">
        <caption>Tests started each week</caption>
        <thead>
          <tr>
            <th>Week of</th>
            <th>Tests</th>
            <th>Projects</th>
          </tr>
        </thead>
        <tbody>
          {weeks.map((w) => (
            <tr key={w.week}>
              <td>{shortDate(w.week)}</td>
              <td>{w.tests}</td>
              <td>{w.projects}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

// ---------------------------------------------------------------- score trend

type Point = { code: string; score: number | null };

/** "Up 5 since C-0001" style change between the first and last scored test. */
export function scoreChange(points: Point[]) {
  const scored = points.filter((p) => p.score != null) as { code: string; score: number }[];
  if (scored.length < 2) return null;
  const first = scored[0];
  const last = scored[scored.length - 1];
  return { delta: last.score - first.score, from: first, to: last };
}

/**
 * A small line of the safety score after each recent test, with the change beside it. Higher is
 * better, so up reads green and down reads red, always with an arrow and a number.
 */
export function ScoreTrend({ points }: { points: Point[] }) {
  const change = scoreChange(points);
  if (!change) return null;
  const W = 64;
  const H = 22;
  const scores = points.map((p) => p.score).filter((s): s is number => s != null);
  const lo = Math.min(...scores);
  const hi = Math.max(...scores);
  const span = Math.max(hi - lo, 10);
  const mid = (hi + lo) / 2;
  const x = (i: number) => 3 + (i * (W - 6)) / Math.max(points.length - 1, 1);
  const y = (s: number) => H / 2 - ((s - mid) / span) * (H - 8);
  const path = points
    .map((p, i) => (p.score == null ? null : `${x(i).toFixed(1)},${y(p.score).toFixed(1)}`))
    .filter(Boolean)
    .join(' L');
  const lastIdx = points.findLastIndex((p) => p.score != null);
  const { delta } = change;
  const Icon = delta > 0 ? TrendingUp : delta < 0 ? TrendingDown : Minus;
  const words =
    delta === 0
      ? `Score unchanged at ${change.to.score} since ${change.from.code}`
      : `Score ${delta > 0 ? 'up' : 'down'} ${Math.abs(delta)}, from ${change.from.score} after ${change.from.code} to ${change.to.score} after ${change.to.code}`;
  return (
    <span className="inline-flex items-center gap-1.5" title={words}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden className="shrink-0">
        <path
          d={`M${path}`}
          fill="none"
          className="stroke-muted"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle
          cx={x(lastIdx)}
          cy={y(points[lastIdx].score as number)}
          r={3}
          className="fill-accent stroke-surface"
          strokeWidth={2}
        />
      </svg>
      <span
        className={cn(
          'inline-flex items-center gap-0.5 text-xs font-medium tabular-nums',
          delta > 0 ? 'text-ok' : delta < 0 ? 'text-crit' : 'text-muted',
        )}
      >
        <Icon className="h-3.5 w-3.5" aria-hidden />
        {delta > 0 ? `+${delta}` : delta < 0 ? `−${Math.abs(delta)}` : '0'}
      </span>
      <span className="sr-only">{words}</span>
    </span>
  );
}

// ---------------------------------------------------------------- open findings by severity

export const SEVERITY_ORDER: Severity[] = ['Critical', 'High', 'Medium', 'Low'];
const SEVERITY_FILL: Record<Severity, string> = {
  Critical: 'bg-crit',
  High: 'bg-high',
  Medium: 'bg-med',
  Low: 'bg-low',
};

/** One thin bar split by severity, with a legend that names each part and its count. */
export function SeverityBreakdown({ open }: { open: Record<Severity, number> }) {
  const total = SEVERITY_ORDER.reduce((n, s) => n + open[s], 0);
  if (!total)
    return (
      <p className="flex items-center gap-2 text-sm">
        <CircleCheck className="h-4 w-4 shrink-0 text-ok" aria-hidden />
        <span>
          <span className="font-medium">No open findings.</span>{' '}
          <span className="text-muted">Nothing is waiting to be fixed.</span>
        </span>
      </p>
    );
  return (
    <div>
      <div
        className="flex h-2 gap-0.5 overflow-hidden rounded-full"
        role="img"
        aria-label={SEVERITY_ORDER.map((s) => `${open[s]} ${s}`).join(', ')}
      >
        {SEVERITY_ORDER.filter((s) => open[s] > 0).map((s) => (
          <span
            key={s}
            className={cn('h-full first:rounded-l-full last:rounded-r-full', SEVERITY_FILL[s])}
            style={{ flexGrow: open[s] }}
            title={`${open[s]} ${s}`}
          />
        ))}
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5">
        {SEVERITY_ORDER.map((s) => (
          <li key={s} className="flex items-center gap-2 text-sm">
            <span className={cn('h-2 w-2 shrink-0 rounded-full', SEVERITY_FILL[s])} aria-hidden />
            <span className={open[s] ? '' : 'text-muted'}>{s}</span>
            <span className={cn('ml-auto tabular-nums', open[s] ? 'font-semibold' : 'text-faint')}>
              {open[s]}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
