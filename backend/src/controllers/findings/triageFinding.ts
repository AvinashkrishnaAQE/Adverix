import type { Request, Response } from 'express';
import { z } from 'zod';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { audit } from '../../services/audit/audit.service.js';
import { assertEditable, loadProject } from '../../services/projects/project.service.js';
import { triageFinding as saveTriage } from '../../queries/findings.queries.js';
import { triageFindingSchema } from '../../validators/findings.validators.js';

/** Sets a finding's status and/or the human break / not-break label. */
export default async function triageFinding(req: Request, res: Response): Promise<void> {
  const user = (req as AuthedRequest).user;
  const p = await loadProject(req.params.projectId, user.id);
  assertEditable(p);
  if (!z.string().uuid().safeParse(req.params.findingId).success)
    throw ApiError.notFound('Finding');
  const b = triageFindingSchema.parse(req.body);

  const findingId = await saveTriage(req.params.findingId, p.id, {
    status: b.status ?? null,
    setLabel: b.humanLabel !== undefined,
    label: b.humanLabel ?? null,
    userId: user.id,
  });
  if (!findingId) throw ApiError.notFound('Finding');

  await audit('finding.triaged', {
    userId: user.id,
    projectId: p.id,
    ip: req.ip,
    detail: { findingId, ...b },
  });
  res.json({ ok: true });
}
