import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { loadCampaign } from '../../services/campaigns/campaign.service.js';
import { listEventsAfter } from '../../queries/campaign-events.queries.js';

/** Events after the given id, for polling. */
export default async function getCampaignEvents(req: Request, res: Response): Promise<void> {
  const { c } = await loadCampaign(
    req.params.projectId,
    req.params.campaignId,
    (req as AuthedRequest).user.id,
  );
  const after = Number(req.query.after ?? 0) || 0;
  const events = await listEventsAfter(c.id, after);
  res.json({ events, status: c.status });
}
