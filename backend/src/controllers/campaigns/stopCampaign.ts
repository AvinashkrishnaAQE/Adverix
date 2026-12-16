import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { audit } from '../../services/audit/audit.service.js';
import { loadCampaign } from '../../services/campaigns/campaign.service.js';
import { assertCanWork } from '../../services/projects/project.service.js';
import { query } from '../../shared/config/database.js';

/** Kill switch: the running campaign sees stop_requested before its next attack. */
export default async function stopCampaign(req: Request, res: Response): Promise<void> {
  const user = (req as AuthedRequest).user;
  const { p, c } = await loadCampaign(req.params.projectId, req.params.campaignId, user.id);
  assertCanWork(p);
  if (!['queued', 'running'].includes(c.status))
    throw ApiError.conflict('This campaign is not running.');

  await query('UPDATE campaigns SET stop_requested = true, stop_reason = $2 WHERE id = $1', [
    c.id,
    `Stopped by ${user.name}.`,
  ]);
  // A queued campaign that never started can be closed right away.
  await query(
    "UPDATE campaigns SET status = 'stopped', finished_at = now() WHERE id = $1 AND status = 'queued'",
    [c.id],
  );

  await audit('campaign.killed', {
    userId: user.id,
    projectId: p.id,
    ip: req.ip,
    detail: { campaignId: c.id },
  });
  res.json({ ok: true });
}
