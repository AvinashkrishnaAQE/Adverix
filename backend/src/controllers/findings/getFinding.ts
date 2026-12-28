import type { Request, Response } from 'express';
import { z } from 'zod';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { loadProject } from '../../services/projects/project.service.js';
import { findFindingDetail } from '../../queries/findings.queries.js';

export default async function getFinding(req: Request, res: Response): Promise<void> {
  const p = await loadProject(req.params.projectId, (req as AuthedRequest).user.id);
  if (!z.string().uuid().safeParse(req.params.findingId).success)
    throw ApiError.notFound('Finding');
  const finding = await findFindingDetail(req.params.findingId, p.id);
  if (!finding) throw ApiError.notFound('Finding');
  res.json({ finding });
}
