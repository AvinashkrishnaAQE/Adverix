'use client';

import { ArrowRight, Check, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { cn } from '@/lib/utils';

export interface Step {
  key: string;
  done: boolean;
  title: string;
  why: string;
  href: string;
  action: string;
}

/**
 * The first-run path through a project: connect, get permission, run a test, read the results,
 * check the judges. Each step links to where it is done and ticks itself off from real data.
 * It hides once every step is done, or when the user dismisses it (remembered per project).
 */
export function GettingStarted({ projectId, steps }: { projectId: string; steps: Step[] }) {
  const storageKey = `provvex-getting-started-hidden:${projectId}`;
  const [hidden, setHidden] = useState(true);
  useEffect(() => setHidden(localStorage.getItem(storageKey) === '1'), [storageKey]);

  const done = steps.filter((s) => s.done).length;
  if (hidden || done === steps.length) return null;
  const next = steps.find((s) => !s.done)!;

  return (
    <section
      aria-labelledby="getting-started"
      className="animate-rise overflow-hidden rounded-lg border border-accent/30 bg-accent/[0.05]"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 px-4 pt-4 sm:px-6 sm:pt-5">
        <div>
          <h2 id="getting-started" className="text-lg font-semibold">
            Getting started
          </h2>
          <p className="text-sm text-muted">
            {done} of {steps.length} done. Next: {next.title.toLowerCase()}.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            localStorage.setItem(storageKey, '1');
            setHidden(true);
          }}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted hover:bg-raised hover:text-fg"
        >
          <X className="h-3.5 w-3.5" /> Hide
        </button>
      </div>
      <div className="mx-4 mt-3 h-1 overflow-hidden rounded-full bg-raised sm:mx-6">
        <div
          className="h-full origin-left animate-grow-x rounded-full bg-accent transition-[width] duration-700"
          style={{ width: `${(100 * done) / steps.length}%` }}
        />
      </div>
      <ol className="mt-2 divide-y divide-line/70 px-2 pb-2 sm:px-3">
        {steps.map((s, i) => {
          const isNext = s.key === next.key;
          return (
            <li
              key={s.key}
              className={cn(
                'flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-md px-2 py-3 sm:px-3',
                isNext && 'bg-surface',
              )}
            >
              <span
                className={cn(
                  'flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold',
                  s.done
                    ? 'border-ok bg-ok text-bg'
                    : isNext
                      ? 'border-accent text-accent'
                      : 'border-line text-faint',
                )}
              >
                {s.done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : i + 1}
              </span>
              <span className="min-w-[12rem] flex-1">
                <span
                  className={cn(
                    'block text-sm font-medium',
                    s.done && 'text-muted line-through decoration-line',
                  )}
                >
                  {s.title}
                </span>
                {!s.done && <span className="block text-xs text-muted">{s.why}</span>}
              </span>
              {!s.done && (
                <Link
                  href={s.href}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                    isNext
                      ? 'bg-accent text-accent-fg hover:bg-accent/90'
                      : 'text-accent hover:bg-accent/10',
                  )}
                >
                  {s.action} <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
