import { describe, expect, it } from 'vitest';

import { paginated, parsePagination, totalFrom } from '../../src/shared/utils/pagination.js';

describe('parsePagination', () => {
  it('uses page 1 and 25 per page by default', () => {
    expect(parsePagination({})).toEqual({ page: 1, pageSize: 25, limit: 25, offset: 0 });
  });

  it('reads query-string numbers and works out the offset', () => {
    expect(parsePagination({ page: '3', pageSize: '10' })).toEqual({
      page: 3,
      pageSize: 10,
      limit: 10,
      offset: 20,
    });
  });

  it('refuses page sizes that are not offered, and page 0', () => {
    expect(() => parsePagination({ pageSize: '7' })).toThrow();
    expect(() => parsePagination({ page: '0' })).toThrow();
  });

  it('ignores other query fields', () => {
    expect(parsePagination({ page: '2', action: 'login' }).offset).toBe(25);
  });
});

describe('totalFrom', () => {
  it('reads the window count, or 0 for an empty page', () => {
    expect(totalFrom([{ total_count: '42' }, { total_count: '42' }])).toBe(42);
    expect(totalFrom([{ total_count: null }])).toBe(0);
    expect(totalFrom([])).toBe(0);
  });
});

describe('paginated', () => {
  it('builds the reply shape with at least one page', () => {
    expect(paginated(['a'], 51, { page: 1, pageSize: 25 })).toEqual({
      items: ['a'],
      page: 1,
      pageSize: 25,
      total: 51,
      totalPages: 3,
    });
    expect(paginated([], 0, { page: 1, pageSize: 25 }).totalPages).toBe(1);
  });
});
