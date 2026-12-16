import type { Request, Response } from 'express';

import { rejudgeCampaign as rejudge } from '../../agents/rejudge.js';
import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { audit } from '../../services/audit/audit.service.js';
import { loadCampaign } from '../../services/campaigns/campaign.service.js';
import { assertCanWork, contextFor } from '../../services/projects/project.service.js';

const FINISHED = ['completed', 'stopped', 'budget_exhausted', 'failed'];

/** Re-scores a finished campaign's stored transcripts with the current built-in judge rules. Free: no target calls, no model calls. */
export default async function rejudgeCampaign(req: Request, res: Response): Promise<void> {
  const user = (req as AuthedRequest).user;
  const { p, c } = await loadCampaign(req.params.projectId, req.params.campaignId, user.id);
  assertCanWork(p);
  if (!FINISHED.includes(c.status))
    throw ApiError.conflict('Re-judge a campaign once it has finished.');

  const result = await rejudge(
    {
      id: c.id,
      code: c.code,
      forge_model: (c.forge_model as string | null) ?? null,
      judge_model: (c.judge_model as string | null) ?? null,
    },
    contextFor(p),
    user.name,
  );

  await audit('campaign.rejudged', {
    userId: user.id,
    projectId: p.id,
    ip: req.ip,
    detail: { campaignId: c.id, criteria: result.criteria, changed: result.changes.length },
  });
  res.json(result);
}
