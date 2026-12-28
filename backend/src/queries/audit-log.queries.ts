/** Every query on the audit_log table (append-only: rows are only ever added). */
import { query } from '../shared/config/database.js';

/** Adds one audit entry. Never put secrets or passwords in detail. */
export async function insertAuditEntry(v: {
  action: string;
  userId: string | null;
  projectId: string | null;
  ip: string | null;
  detail: object;
}): Promise<void> {
  await query(
    'INSERT INTO audit_log (action, user_id, project_id, ip, detail) VALUES ($1, $2, $3, $4, $5)',
    [v.action, v.userId, v.projectId, v.ip, v.detail],
  );
}

/**
 * Which log: the workspace log has only events that belong to no project; each project's log has
 * only that project's events.
 */
export type AuditScope = { kind: 'workspace' } | { kind: 'project'; projectId: string };

export interface AuditRow {
  id: string;
  at: string;
  action: string;
  ip: string | null;
  detail: Record<string, unknown>;
  user_name: string | null;
  user_email: string | null;
  total_count: string;
}

/** One page of a log, newest first; total_count on every row. action filters by prefix. */
export async function listAuditPage(
  scope: AuditScope,
  action: string | null,
  limit: number,
  offset: number,
): Promise<AuditRow[]> {
  const where = scope.kind === 'workspace' ? 'l.project_id IS NULL' : 'l.project_id = $4::uuid';
  const params: unknown[] = [action, limit, offset];
  if (scope.kind === 'project') params.push(scope.projectId);
  return query<AuditRow>(
    `SELECT l.id, l.at, l.action, l.ip, l.detail, u.name AS user_name, u.email AS user_email,
            count(*) OVER() AS total_count
     FROM audit_log l
     LEFT JOIN users u ON u.id = l.user_id
     WHERE ${where} AND ($1::text IS NULL OR l.action LIKE $1 || '%')
     ORDER BY l.id DESC LIMIT $2 OFFSET $3`,
    params,
  );
}

/** How many entries a log has (action filters by prefix). */
export async function countAuditEntries(scope: AuditScope, action: string | null): Promise<number> {
  const where = scope.kind === 'workspace' ? 'l.project_id IS NULL' : 'l.project_id = $2::uuid';
  const c = await query<{ n: string }>(
    `SELECT count(*) AS n FROM audit_log l
     WHERE ${where} AND ($1::text IS NULL OR l.action LIKE $1 || '%')`,
    scope.kind === 'project' ? [action, scope.projectId] : [action],
  );
  return Number(c[0]?.n ?? 0);
}
