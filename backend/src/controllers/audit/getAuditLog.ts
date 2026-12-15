import type { Request, Response } from 'express';

import { query } from '../../shared/config/database.js';
import { paginated, parsePagination, totalFrom } from '../../shared/utils/pagination.js';
import { auditQuerySchema } from '../../validators/accounts.validators.js';

/**
 * The workspace's audit trail, newest first (admins only), one numbered page at a time
 * (?page=&pageSize=). `action` filters by prefix, e.g. "auth." or "user.".
 *
 * New entries arriving while someone pages can shift rows along by one; fine for a log people read.
 */
export default async function getAuditLog(req: Request, res: Response): Promise<void> {
  const { action } = auditQuerySchema.parse(req.query);
  const pg = parsePagination(req.query);
  const rows = await query<{
    id: string;
    at: string;
    action: string;
    ip: string | null;
    detail: Record<string, unknown>;
    user_name: string | null;
    user_email: string | null;
    project_id: string | null;
    project_name: string | null;
    total_count: string;
  }>(
    `SELECT l.id, l.at, l.action, l.ip, l.detail, u.name AS user_name, u.email AS user_email,
            l.project_id, p.name AS project_name, count(*) OVER() AS total_count
     FROM audit_log l
     LEFT JOIN users u ON u.id = l.user_id
     LEFT JOIN projects p ON p.id = l.project_id
     WHERE ($1::text IS NULL OR l.action LIKE $1 || '%')
     ORDER BY l.id DESC LIMIT $2 OFFSET $3`,
    [action || null, pg.limit, pg.offset],
  );
  let total = totalFrom(rows);
  // Past the last page: the window count is missing, so count on its own.
  if (!rows.length && pg.page > 1) {
    const c = await query<{ n: string }>(
      `SELECT count(*) AS n FROM audit_log WHERE ($1::text IS NULL OR action LIKE $1 || '%')`,
      [action || null],
    );
    total = Number(c[0]?.n ?? 0);
  }
  res.json(
    paginated(
      rows.map((r) => ({
        id: Number(r.id),
        at: r.at,
        action: r.action,
        ip: r.ip,
        detail: r.detail,
        user: r.user_name ? { name: r.user_name, email: r.user_email } : null,
        project: r.project_id ? { id: r.project_id, name: r.project_name } : null,
      })),
      total,
      pg,
    ),
  );
}
