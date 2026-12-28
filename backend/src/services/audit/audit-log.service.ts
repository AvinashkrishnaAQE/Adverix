import {
  type AuditScope,
  countAuditEntries,
  listAuditPage,
} from '../../queries/audit-log.queries.js';
import { paginated, totalFrom, type PageRequest } from '../../shared/utils/pagination.js';

export type { AuditScope };

/**
 * One numbered page of a log, newest first. `action` filters by prefix, e.g. "auth.".
 * New entries arriving while someone pages can shift rows along by one; fine for a log people read.
 */
export async function readAuditLog(scope: AuditScope, action: string | undefined, pg: PageRequest) {
  const rows = await listAuditPage(scope, action || null, pg.limit, pg.offset);
  let total = totalFrom(rows);
  // Past the last page: the window count is missing, so count on its own.
  if (!rows.length && pg.page > 1) total = await countAuditEntries(scope, action || null);
  return paginated(
    rows.map((r) => ({
      id: Number(r.id),
      at: r.at,
      action: r.action,
      ip: r.ip,
      detail: r.detail,
      user: r.user_name ? { name: r.user_name, email: r.user_email } : null,
    })),
    total,
    pg,
  );
}
