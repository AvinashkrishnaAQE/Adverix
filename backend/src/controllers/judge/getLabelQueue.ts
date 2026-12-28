import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { loadProject } from '../../services/projects/project.service.js';
import { countLabelQueue, listLabelQueue } from '../../queries/attacks.queries.js';

/**
 * Attack conversations a person can label for the accuracy check. The verdict Provvex gave is
 * left out on purpose, so it cannot sway the label.
 */
export default async function getLabelQueue(req: Request, res: Response): Promise<void> {
  const p = await loadProject(req.params.projectId, (req as AuthedRequest).user.id);
  const show =
    req.query.show === 'labelled' ? 'labelled' : req.query.show === 'all' ? 'all' : 'unlabelled';
  const attacks = await listLabelQueue(p.id, show);
  const counts = await countLabelQueue(p.id);
  res.json({ attacks, counts });
}
