import { insertAuditEntry } from '../../queries/audit-log.queries.js';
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
    await insertAuditEntry({
      action,
      userId: opts.userId ?? null,
      projectId: opts.projectId ?? null,
      ip: opts.ip ?? null,
      detail: opts.detail ?? {},
    });
  } catch (err) {
    logger.error({ err: (err as Error).message, action }, 'audit write failed');
  }
}
