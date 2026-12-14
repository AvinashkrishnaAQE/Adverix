import type { Request, Response } from 'express';

import { scorecard } from '../../agents/myScore.js';
import type { AuthedRequest } from '../../api/middleware/auth.js';
import { loadProject } from '../../services/projects/project.service.js';

/** Resilience Score, per-family gates, time to break and judge agreement. */
export default async function getScorecard(req: Request, res: Response): Promise<void> {
  const p = await loadProject(req.params.projectId, (req as AuthedRequest).user.id);
  res.json(await scorecard(p.id));
}
