import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { audit } from '../../services/audit/audit.service.js';
import { assertRedTeamAdmin, loadProject } from '../../services/projects/project.service.js';
import { hasActiveCampaign } from '../../queries/campaigns.queries.js';
import { archiveProject as archive } from '../../queries/projects.queries.js';

export default async function archiveProject(req: Request, res: Response): Promise<void> {
  const user = (req as AuthedRequest).user;
  const row = await loadProject(req.params.projectId, user.id);
  assertRedTeamAdmin(row);
  if (await hasActiveCampaign(row.id)) throw ApiError.conflict('Stop the running campaign first.');

  await archive(row.id);
  await audit('project.archived', { userId: user.id, projectId: row.id, ip: req.ip });
  res.json({ ok: true });
}
