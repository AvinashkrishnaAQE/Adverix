import type { Request, Response } from 'express';

import { readAuditLog } from '../../services/audit/audit-log.service.js';
import { parsePagination } from '../../shared/utils/pagination.js';
import { auditQuerySchema } from '../../validators/accounts.validators.js';

/**
 * The workspace log (workspace admins only): sign-ins, invites, access and password changes.
 * Project events are never here; each project keeps its own log for its Red team admins.
 */
export default async function getAuditLog(req: Request, res: Response): Promise<void> {
  const { action } = auditQuerySchema.parse(req.query);
  res.json(await readAuditLog({ kind: 'workspace' }, action, parsePagination(req.query)));
}
