import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { audit } from '../../services/audit/audit.service.js';
import { loadProject } from '../../services/projects/project.service.js';
import { query } from '../../shared/config/database.js';

/** Brings an archived project back: editable again and tests can run. Same rights as archiving. */
export default async function restoreProject(req: Request, res: Response): Promise<void> {
  const user = (req as AuthedRequest).user;
  const row = await loadProject(req.params.projectId, user.id);
  if (row.member_role !== 'owner')
    throw ApiError.forbidden('Only the owner can restore a project.');
  if (!row.archived_at) throw ApiError.conflict('This project is not archived.');

  await query(
    'UPDATE projects SET archived_at = NULL, updated_at = now() WHERE id = $1 AND archived_at IS NOT NULL',
    [row.id],
  );
  await audit('project.restored', { userId: user.id, projectId: row.id, ip: req.ip });
  res.json({ ok: true });
}
