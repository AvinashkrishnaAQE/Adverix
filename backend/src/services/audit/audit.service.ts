import { query } from '../../shared/config/database.js';
import { logger } from '../../shared/utils/logger.js';

/** Append-only audit trail. Never put secrets or passwords in `detail`. */
export async function audit(
  action: string,
  opts: {
    userId?: string | null;
    projectId?: string | null;
    ip?: string | null;
    detail?: object;
  } = {},
): Promise<void> {
  try {
    await query(
      'INSERT INTO audit_log (action, user_id, project_id, ip, detail) VALUES ($1, $2, $3, $4, $5)',
      [action, opts.userId ?? null, opts.projectId ?? null, opts.ip ?? null, opts.detail ?? {}],
    );
  } catch (err) {
    logger.error({ err: (err as Error).message, action }, 'audit write failed');
  }
}
