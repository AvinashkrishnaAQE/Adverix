import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { loadProject, publicProject, readiness } from '../../services/projects/project.service.js';

export default async function getProject(req: Request, res: Response): Promise<void> {
  const row = await loadProject(req.params.projectId, (req as AuthedRequest).user.id);
  res.json({ project: publicProject(row), readiness: await readiness(row) });
}
