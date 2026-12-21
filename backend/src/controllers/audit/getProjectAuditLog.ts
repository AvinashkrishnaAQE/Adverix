import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { readAuditLog } from '../../services/audit/audit-log.service.js';
import { assertRedTeamAdmin, loadProject } from '../../services/projects/project.service.js';
import { parsePagination } from '../../shared/utils/pagination.js';
import { auditQuerySchema } from '../../validators/accounts.validators.js';

/** One project's log, visible only to that project's Red team admins. */
export default async function getProjectAuditLog(req: Request, res: Response): Promise<void> {
  const user = (req as AuthedRequest).user;
  const p = await loadProject(req.params.projectId, user.id);
  assertRedTeamAdmin(p);
  const { action } = auditQuerySchema.parse(req.query);
  res.json(
    await readAuditLog({ kind: 'project', projectId: p.id }, action, parsePagination(req.query)),
  );
}
