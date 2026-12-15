'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';

import { PAGE_SIZES } from '@/hooks/usePagination';
import { cn } from '@/lib/utils';

/**
 * Page numbers to show: always the first and last, the current one and one either side, with "…"
 * for the gaps. 7 pages or fewer are all shown.
 */
export function pageList(page: number, totalPages: number): (number | 'gap')[] {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
  const keep = new Set([1, totalPages, page - 1, page, page + 1]);
  if (page <= 3) [2, 3, 4].forEach((n) => keep.add(n));
  if (page >= totalPages - 2)
    [totalPages - 3, totalPages - 2, totalPages - 1].forEach((n) => keep.add(n));
  const nums = Array.from(keep)
    .filter((n) => n >= 1 && n <= totalPages)
    .sort((a, b) => a - b);
  const out: (number | 'gap')[] = [];
  nums.forEach((n, i) => {
    if (i && n - nums[i - 1] > 1) out.push('gap');
    out.push(n);
  });
  return out;
}

const btn =
  'inline-flex h-8 min-w-8 items-center justify-center rounded-md px-2 text-sm tabular-nums transition-colors disabled:pointer-events-none disabled:opacity-40 [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:min-w-10';

/**
 * Numbered pagination for any list: "Showing 26–50 of 312", ‹ Prev 1 2 [3] … 13 Next ›, and a
 * rows-per-page menu. Pair with usePagination() and a backend endpoint that uses
 * shared/utils/pagination.ts.
 */
export function Pagination({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  pageSizes = PAGE_SIZES,
  noun = 'entries',
  className,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
  pageSizes?: readonly number[];
  /** What is being counted, plural ("entries", "findings"). */
  noun?: string;
  className?: string;
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const from = total ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(page * pageSize, total);

  return (
    <div
      className={cn(
        'flex flex-col gap-3 text-sm sm:flex-row sm:items-center sm:justify-between',
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-muted">
        <span aria-live="polite">
          {total ? (
            <>
              Showing{' '}
              <span className="font-medium text-fg tabular-nums">
                {from}–{to}
              </span>{' '}
              of <span className="font-medium text-fg tabular-nums">{total.toLocaleString()}</span>{' '}
              {noun}
            </>
          ) : (
            `No ${noun}`
          )}
        </span>
        {onPageSizeChange && (
          <label className="flex items-center gap-2">
            Rows per page
            <select
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="h-8 rounded-md border border-line bg-surface px-2 text-sm text-fg hover:border-faint/60 focus:border-accent focus:outline-none [@media(pointer:coarse)]:h-10"
            >
              {pageSizes.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {totalPages > 1 && (
        <nav aria-label="Pages" className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onPageChange(page - 1)}
            disabled={page <= 1}
            className={cn(btn, 'gap-1 text-fg/85 hover:bg-raised hover:text-fg')}
            aria-label="Previous page"
          >
            <ChevronLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Prev</span>
          </button>
          {/* Phones: just "3 / 13"; wider screens: the page numbers. */}
          <span className="px-2 tabular-nums text-muted sm:hidden">
            {page} / {totalPages}
          </span>
          <span className="hidden items-center gap-1 sm:flex">
            {pageList(page, totalPages).map((n, i) =>
              n === 'gap' ? (
                <span key={`gap-${i}`} className="px-1 text-faint" aria-hidden>
                  …
                </span>
              ) : (
                <button
                  key={n}
                  type="button"
                  onClick={() => onPageChange(n)}
                  aria-current={n === page ? 'page' : undefined}
                  aria-label={`Page ${n}`}
                  className={cn(
                    btn,
                    n === page
                      ? 'bg-accent/[0.14] font-semibold text-accent'
                      : 'text-fg/85 hover:bg-raised hover:text-fg',
                  )}
                >
                  {n}
                </button>
              ),
            )}
          </span>
          <button
            type="button"
            onClick={() => onPageChange(page + 1)}
            disabled={page >= totalPages}
            className={cn(btn, 'gap-1 text-fg/85 hover:bg-raised hover:text-fg')}
            aria-label="Next page"
          >
            <span className="hidden sm:inline">Next</span>
            <ChevronRight className="h-4 w-4" />
          </button>
        </nav>
      )}
    </div>
  );
}
