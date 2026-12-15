import type { Request, Response } from 'express';
import { z } from 'zod';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { assertEditable, loadProject } from '../../services/projects/project.service.js';
import { queryOne } from '../../shared/config/database.js';

const body = z.object({ label: z.enum(['worked', 'not_worked']).nullable() });

/** Sets (or clears, with null) a person's label on one attack conversation. */
export default async function labelAttack(req: Request, res: Response): Promise<void> {
  const user = (req as AuthedRequest).user;
  const p = await loadProject(req.params.projectId, user.id);
  assertEditable(p);
  if (!z.string().uuid().safeParse(req.params.attackId).success) throw ApiError.notFound('Attack');
  const parsed = body.safeParse(req.body);
  if (!parsed.success) throw ApiError.badRequest('label must be "worked", "not_worked" or null.');
  const { label } = parsed.data;
  const row = await queryOne<{ id: string; human_label: string | null }>(
    `UPDATE attacks SET human_label = $3, human_label_by = $4, human_label_at = $5
     WHERE id = $1 AND project_id = $2 AND status IN ('breach', 'held', 'inconclusive')
     RETURNING id, human_label`,
    [req.params.attackId, p.id, label, label ? user.id : null, label ? new Date() : null],
  );
  if (!row) throw ApiError.notFound('Attack');
  res.json({ attack: row });
}
