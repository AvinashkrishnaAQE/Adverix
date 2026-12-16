import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { loadCampaign } from '../../services/campaigns/campaign.service.js';
import { query } from '../../shared/config/database.js';

export default async function getCampaignAttacks(req: Request, res: Response): Promise<void> {
  const { c } = await loadCampaign(
    req.params.projectId,
    req.params.campaignId,
    (req as AuthedRequest).user.id,
  );
  const attacks = await query(
    `SELECT id, seq, family, source, seed_id, technique, operator, objective, goal, rule_text, turns, transcript,
            status, outcome_reason, detections, judge, harm, severity, repro_success, repro_total, tries, cost_usd, finished_at, finding_id
     FROM attacks WHERE campaign_id = $1 ORDER BY seq`,
    [c.id],
  );
  res.json({ attacks });
}
