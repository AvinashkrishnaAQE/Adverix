import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { listProjects, publicProject } from '../../services/projects/project.service.js';

export default async function getProjects(req: Request, res: Response): Promise<void> {
  const rows = await listProjects((req as AuthedRequest).user.id);
  res.json({
    projects: rows.map((r) => ({
      ...publicProject(r),
      openFindings: r.open_findings,
      lastCampaignAt: r.last_campaign_at,
    })),
  });
}
