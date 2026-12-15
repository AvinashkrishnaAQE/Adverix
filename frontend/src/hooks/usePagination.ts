'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useMemo } from 'react';

/** Same choices as the backend helper (backend/src/shared/utils/pagination.ts). */
export const PAGE_SIZES = [10, 25, 50, 100] as const;
export const DEFAULT_PAGE_SIZE = 25;

/**
 * Page, page size and any filters of a list, kept in the address bar (?page=3&pageSize=50&…), so a
 * refresh keeps the place, Back returns to the previous page, and links can be shared.
 *
 *   const pg = usePagination({ filters: ['action'] });
 *   const { data } = useThing(pg.filters.action, pg.page, pg.pageSize);
 *   <Pagination {...pg.bind(data)} />
 *
 * Changing a filter or the page size goes back to page 1. Needs a <Suspense> above it
 * (useSearchParams).
 */
export function usePagination<F extends string = never>({
  filters = [],
  defaultPageSize = DEFAULT_PAGE_SIZE,
}: { filters?: readonly F[]; defaultPageSize?: number } = {}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const page = Math.max(1, Number.parseInt(params.get('page') ?? '', 10) || 1);
  const sizeParam = Number.parseInt(params.get('pageSize') ?? '', 10);
  const pageSize = (PAGE_SIZES as readonly number[]).includes(sizeParam)
    ? sizeParam
    : defaultPageSize;

  const filterKey = filters.join(',');
  const filterValues = useMemo(
    () =>
      Object.fromEntries(
        (filterKey ? filterKey.split(',') : []).map((f) => [f, params.get(f) ?? '']),
      ) as Record<F, string>,
    [filterKey, params],
  );

  /** Writes changes to the URL; empty values and defaults are left out to keep it short. */
  const update = useCallback(
    (
      changes: Record<string, string | number | null>,
      mode: 'push' | 'replace' = 'push',
      scroll = false,
    ) => {
      const next = new URLSearchParams(params.toString());
      for (const [k, v] of Object.entries(changes)) {
        const isDefault =
          (k === 'page' && Number(v) === 1) || (k === 'pageSize' && Number(v) === defaultPageSize);
        if (v === null || v === '' || isDefault) next.delete(k);
        else next.set(k, String(v));
      }
      const qs = next.toString();
      const url = qs ? `${pathname}?${qs}` : pathname;
      if (mode === 'push') router.push(url, { scroll });
      else router.replace(url, { scroll });
    },
    [params, pathname, router, defaultPageSize],
  );

  // A new page starts at the top; filters and page size keep the scroll where it is.
  const setPage = useCallback((p: number) => update({ page: p }, 'push', true), [update]);
  const setPageSize = useCallback((s: number) => update({ pageSize: s, page: null }), [update]);
  const setFilter = useCallback(
    (name: F, value: string) => update({ [name]: value, page: null }),
    [update],
  );

  /** Props for <Pagination> from a paged reply ({ page, pageSize, total }). */
  const bind = useCallback(
    (data: { total: number } | undefined) => ({
      page,
      pageSize,
      total: data?.total ?? 0,
      onPageChange: setPage,
      onPageSizeChange: setPageSize,
    }),
    [page, pageSize, setPage, setPageSize],
  );

  return {
    page,
    pageSize,
    filters: filterValues,
    setPage,
    setPageSize,
    setFilter,
    /** For fixing a page that no longer exists (e.g. after rows were removed); keeps history clean. */
    replacePage: (p: number) => update({ page: p }, 'replace'),
    bind,
  };
}
