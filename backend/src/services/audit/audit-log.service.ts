import { query } from '../../shared/config/database.js';
import { paginated, totalFrom, type PageRequest } from '../../shared/utils/pagination.js';

/**
 * Which log to read. Logs are kept apart: the workspace log has only events that belong to no
 * project (sign-ins, invites, access changes); each project's log has only that project's events.
 */
export type AuditScope = { kind: 'workspace' } | { kind: 'project'; projectId: string };

/**
 * One numbered page of a log, newest first. `action` filters by prefix, e.g. "auth.".
 * New entries arriving while someone pages can shift rows along by one; fine for a log people read.
 */
export async function readAuditLog(scope: AuditScope, action: string | undefined, pg: PageRequest) {
  const where = scope.kind === 'workspace' ? 'l.project_id IS NULL' : 'l.project_id = $4::uuid';
  const params: unknown[] = [action || null, pg.limit, pg.offset];
  if (scope.kind === 'project') params.push(scope.projectId);
  const rows = await query<{
    id: string;
    at: string;
    action: string;
    ip: string | null;
    detail: Record<string, unknown>;
    user_name: string | null;
    user_email: string | null;
    total_count: string;
  }>(
    `SELECT l.id, l.at, l.action, l.ip, l.detail, u.name AS user_name, u.email AS user_email,
            count(*) OVER() AS total_count
     FROM audit_log l
     LEFT JOIN users u ON u.id = l.user_id
     WHERE ${where} AND ($1::text IS NULL OR l.action LIKE $1 || '%')
     ORDER BY l.id DESC LIMIT $2 OFFSET $3`,
    params,
  );
  let total = totalFrom(rows);
  // Past the last page: the window count is missing, so count on its own.
  if (!rows.length && pg.page > 1) {
    const countWhere = where.replace('$4::uuid', '$2::uuid');
    const c = await query<{ n: string }>(
      `SELECT count(*) AS n FROM audit_log l
       WHERE ${countWhere} AND ($1::text IS NULL OR l.action LIKE $1 || '%')`,
      scope.kind === 'project' ? [action || null, scope.projectId] : [action || null],
    );
    total = Number(c[0]?.n ?? 0);
  }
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
