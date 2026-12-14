import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { CAMPAIGN_COLUMNS } from '../../services/campaigns/campaign.service.js';
import { loadProject } from '../../services/projects/project.service.js';
import { query } from '../../shared/config/database.js';

export default async function getCampaigns(req: Request, res: Response): Promise<void> {
  const p = await loadProject(req.params.projectId, (req as AuthedRequest).user.id);
  const campaigns = await query(
    `SELECT ${CAMPAIGN_COLUMNS} FROM campaigns WHERE project_id = $1 ORDER BY created_at DESC LIMIT 100`,
    [p.id],
  );
  res.json({ campaigns });
}
