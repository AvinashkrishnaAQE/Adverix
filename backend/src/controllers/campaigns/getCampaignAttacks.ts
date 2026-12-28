import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { loadCampaign } from '../../services/campaigns/campaign.service.js';
import { listCampaignAttacks } from '../../queries/attacks.queries.js';

export default async function getCampaignAttacks(req: Request, res: Response): Promise<void> {
  const { c } = await loadCampaign(
    req.params.projectId,
    req.params.campaignId,
    (req as AuthedRequest).user.id,
  );
  const attacks = await listCampaignAttacks(c.id);
  res.json({ attacks });
}
