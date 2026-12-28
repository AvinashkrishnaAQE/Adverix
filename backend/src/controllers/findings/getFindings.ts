import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { loadProject } from '../../services/projects/project.service.js';
import { listProjectFindings } from '../../queries/findings.queries.js';
import { findingFilterSchema } from '../../validators/findings.validators.js';

export default async function getFindings(req: Request, res: Response): Promise<void> {
  const p = await loadProject(req.params.projectId, (req as AuthedRequest).user.id);
  const filter = findingFilterSchema.parse(req.query);
  const findings = await listProjectFindings(p.id, filter);
  res.json({ findings });
}
