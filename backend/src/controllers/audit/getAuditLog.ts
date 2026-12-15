import type { Request, Response } from 'express';

import { query } from '../../shared/config/database.js';
import { auditQuerySchema } from '../../validators/accounts.validators.js';

/**
 * The workspace's audit trail, newest first (admins only). Pages backwards with `before` (an id);
 * `action` filters by prefix, e.g. "auth." or "user.".
 */
export default async function getAuditLog(req: Request, res: Response): Promise<void> {
  const { before, limit, action } = auditQuerySchema.parse(req.query);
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
  }>(
    `SELECT l.id, l.at, l.action, l.ip, l.detail, u.name AS user_name, u.email AS user_email,
            l.project_id, p.name AS project_name
     FROM audit_log l
     LEFT JOIN users u ON u.id = l.user_id
     LEFT JOIN projects p ON p.id = l.project_id
     WHERE ($1::bigint IS NULL OR l.id < $1) AND ($2::text IS NULL OR l.action LIKE $2 || '%')
     ORDER BY l.id DESC LIMIT $3`,
    [before ?? null, action || null, limit + 1],
  );
  const page = rows.slice(0, limit);
  res.json({
    entries: page.map((r) => ({
      id: Number(r.id),
      at: r.at,
      action: r.action,
      ip: r.ip,
      detail: r.detail,
      user: r.user_name ? { name: r.user_name, email: r.user_email } : null,
      project: r.project_id ? { id: r.project_id, name: r.project_name } : null,
    })),
    nextBefore: rows.length > limit ? Number(page[page.length - 1].id) : null,
  });
}
