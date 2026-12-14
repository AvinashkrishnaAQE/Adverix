import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { loadCampaign } from '../../services/campaigns/campaign.service.js';
import { query } from '../../shared/config/database.js';

/** Events after the given id, for polling. */
export default async function getCampaignEvents(req: Request, res: Response): Promise<void> {
  const { c } = await loadCampaign(
    req.params.projectId,
    req.params.campaignId,
    (req as AuthedRequest).user.id,
  );
  const after = Number(req.query.after ?? 0) || 0;
  const events = await query(
    'SELECT id, at, agent, kind, message, data FROM campaign_events WHERE campaign_id = $1 AND id > $2 ORDER BY id LIMIT 500',
    [c.id, after],
  );
  res.json({ events, status: c.status });
}
