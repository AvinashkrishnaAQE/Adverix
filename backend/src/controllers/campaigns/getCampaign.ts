import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { loadCampaign } from '../../services/campaigns/campaign.service.js';
import { countAttacksByFamilyStatus } from '../../queries/attacks.queries.js';
import { listCampaignFindings } from '../../queries/findings.queries.js';

export default async function getCampaign(req: Request, res: Response): Promise<void> {
  const { c } = await loadCampaign(
    req.params.projectId,
    req.params.campaignId,
    (req as AuthedRequest).user.id,
  );
  const findings = await listCampaignFindings(c.id);
  const byFamily = await countAttacksByFamilyStatus(c.id);
  res.json({ campaign: c, findings, byFamily });
}
