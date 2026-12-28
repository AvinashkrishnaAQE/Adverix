import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { loadProject } from '../../services/projects/project.service.js';
import { listProjectCampaigns } from '../../queries/campaigns.queries.js';

export default async function getCampaigns(req: Request, res: Response): Promise<void> {
  const p = await loadProject(req.params.projectId, (req as AuthedRequest).user.id);
  const campaigns = await listProjectCampaigns(p.id);
  res.json({ campaigns });
}
