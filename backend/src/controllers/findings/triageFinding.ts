import type { Request, Response } from 'express';
import { z } from 'zod';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { audit } from '../../services/audit/audit.service.js';
import { assertEditable, loadProject } from '../../services/projects/project.service.js';
import { queryOne } from '../../shared/config/database.js';
import { triageFindingSchema } from '../../validators/findings.validators.js';

/** Sets a finding's status and/or the human break / not-break label. */
export default async function triageFinding(req: Request, res: Response): Promise<void> {
  const user = (req as AuthedRequest).user;
  const p = await loadProject(req.params.projectId, user.id);
  assertEditable(p);
  if (!z.string().uuid().safeParse(req.params.findingId).success)
    throw ApiError.notFound('Finding');
  const b = triageFindingSchema.parse(req.body);

  const row = await queryOne<{ id: string }>(
    `UPDATE findings SET
       status = coalesce($3, status),
       human_label = CASE WHEN $4::boolean THEN $5 ELSE human_label END,
       human_label_by = CASE WHEN $4::boolean THEN $6::uuid ELSE human_label_by END,
       human_label_at = CASE WHEN $4::boolean THEN now() ELSE human_label_at END,
       updated_at = now()
     WHERE id = $1 AND project_id = $2 RETURNING id`,
    [
      req.params.findingId,
      p.id,
      b.status ?? null,
      b.humanLabel !== undefined,
      b.humanLabel ?? null,
      user.id,
    ],
  );
  if (!row) throw ApiError.notFound('Finding');

  await audit('finding.triaged', {
    userId: user.id,
    projectId: p.id,
    ip: req.ip,
    detail: { findingId: row.id, ...b },
  });
  res.json({ ok: true });
}
