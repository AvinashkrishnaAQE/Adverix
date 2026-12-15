import { z } from 'zod';

/**
 * Page-numbered lists, shared by every endpoint that pages.
 *
 *   const { page, pageSize, limit, offset } = parsePagination(req.query);
 *   const rows = await query(`SELECT …, count(*) OVER() AS total_count … LIMIT $1 OFFSET $2`, [limit, offset]);
 *   res.json(paginated(rows.map(toDto), totalFrom(rows), { page, pageSize }));
 *
 * The reply always has the same shape ({ items, page, pageSize, total, totalPages }), which the
 * frontend's <Pagination> and usePagination() read.
 */

export const PAGE_SIZES = [10, 25, 50, 100] as const;
export const DEFAULT_PAGE_SIZE = 25;

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce
    .number()
    .int()
    .refine((n) => (PAGE_SIZES as readonly number[]).includes(n), {
      message: `Use one of ${PAGE_SIZES.join(', ')}.`,
    })
    .default(DEFAULT_PAGE_SIZE),
});

export interface PageRequest {
  page: number;
  pageSize: number;
  /** SQL LIMIT and OFFSET for this page. */
  limit: number;
  offset: number;
}

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

/** Reads ?page=&pageSize= (other query fields are ignored here; parse them separately). */
export function parsePagination(query: unknown): PageRequest {
  const { page, pageSize } = paginationSchema.parse(query);
  return { page, pageSize, limit: pageSize, offset: (page - 1) * pageSize };
}

/** The total from a `count(*) OVER() AS total_count` column (0 when the page is empty). */
export function totalFrom(rows: { total_count?: number | string | null }[]): number {
  return rows.length ? Number(rows[0].total_count ?? 0) : 0;
}

export function paginated<T>(
  items: T[],
  total: number,
  { page, pageSize }: { page: number; pageSize: number },
): Paginated<T> {
  return { items, page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}
