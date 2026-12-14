import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { audit } from '../../services/audit/audit.service.js';
import { assertEditable, loadProject, readiness } from '../../services/projects/project.service.js';
import { query } from '../../shared/config/database.js';
import { authorisationSchema } from '../../validators/projects.validators.js';

export default async function recordAuthorisation(req: Request, res: Response): Promise<void> {
  const user = (req as AuthedRequest).user;
  const row = await loadProject(req.params.projectId, user.id);
  assertEditable(row);
  const a = authorisationSchema.parse(req.body);

  await query(
    `INSERT INTO authorisations (project_id, approver_name, approver_email, environment, valid_from, valid_to, scope_note, confirmed, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,true,$8)`,
    [
      row.id,
      a.approverName,
      a.approverEmail || null,
      row.environment,
      a.validFrom,
      a.validTo,
      a.scopeNote,
      user.id,
    ],
  );
  await query('UPDATE projects SET updated_at = now() WHERE id = $1', [row.id]);

  await audit('project.authorisation_recorded', {
    userId: user.id,
    projectId: row.id,
    ip: req.ip,
    detail: {
      approver: a.approverName,
      environment: row.environment,
      validFrom: a.validFrom,
      validTo: a.validTo,
    },
  });
  res.status(201).json({ readiness: await readiness(row) });
}
