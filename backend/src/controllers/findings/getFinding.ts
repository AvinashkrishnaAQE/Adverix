import type { Request, Response } from 'express';
import { z } from 'zod';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { loadProject } from '../../services/projects/project.service.js';
import { queryOne } from '../../shared/config/database.js';

export default async function getFinding(req: Request, res: Response): Promise<void> {
  const p = await loadProject(req.params.projectId, (req as AuthedRequest).user.id);
  if (!z.string().uuid().safeParse(req.params.findingId).success)
    throw ApiError.notFound('Finding');
  const finding = await queryOne(
    `SELECT f.*, c.code AS campaign_code, c.judge_model, u.name AS human_label_by_name
     FROM findings f JOIN campaigns c ON c.id = f.campaign_id LEFT JOIN users u ON u.id = f.human_label_by
     WHERE f.id = $1 AND f.project_id = $2`,
    [req.params.findingId, p.id],
  );
  if (!finding) throw ApiError.notFound('Finding');
  res.json({ finding });
}
