import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { audit } from '../../services/audit/audit.service.js';
import { loadProject } from '../../services/projects/project.service.js';
import { query, queryOne } from '../../shared/config/database.js';

export default async function archiveProject(req: Request, res: Response): Promise<void> {
  const user = (req as AuthedRequest).user;
  const row = await loadProject(req.params.projectId, user.id);
  if (row.member_role !== 'owner')
    throw ApiError.forbidden('Only the owner can archive a project.');
  const running = await queryOne(
    "SELECT 1 FROM campaigns WHERE project_id = $1 AND status IN ('queued', 'running')",
    [row.id],
  );
  if (running) throw ApiError.conflict('Stop the running campaign first.');

  await query(
    'UPDATE projects SET archived_at = now(), updated_at = now() WHERE id = $1 AND archived_at IS NULL',
    [row.id],
  );
  await audit('project.archived', { userId: user.id, projectId: row.id, ip: req.ip });
  res.json({ ok: true });
}
