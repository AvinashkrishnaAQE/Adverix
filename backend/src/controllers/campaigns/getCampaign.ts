import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { loadCampaign } from '../../services/campaigns/campaign.service.js';
import { query } from '../../shared/config/database.js';

export default async function getCampaign(req: Request, res: Response): Promise<void> {
  const { c } = await loadCampaign(
    req.params.projectId,
    req.params.campaignId,
    (req as AuthedRequest).user.id,
  );
  const findings = await query(
    `SELECT DISTINCT f.id, f.code, f.title, f.severity, f.status, f.campaign_id = $1 AS is_new
     FROM attacks a JOIN findings f ON f.id = a.finding_id
     WHERE a.campaign_id = $1 ORDER BY f.code`,
    [c.id],
  );
  const byFamily = await query(
    'SELECT family, status, count(*)::int AS n FROM attacks WHERE campaign_id = $1 GROUP BY family, status',
    [c.id],
  );
  res.json({ campaign: c, findings, byFamily });
}
