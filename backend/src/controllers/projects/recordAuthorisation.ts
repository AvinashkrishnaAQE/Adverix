import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { audit } from '../../services/audit/audit.service.js';
import { assertEditable, loadProject, readiness } from '../../services/projects/project.service.js';
import { insertAuthorisation } from '../../queries/authorisations.queries.js';
import { touchProject } from '../../queries/projects.queries.js';
import { authorisationSchema } from '../../validators/projects.validators.js';

export default async function recordAuthorisation(req: Request, res: Response): Promise<void> {
  const user = (req as AuthedRequest).user;
  const row = await loadProject(req.params.projectId, user.id);
  assertEditable(row);
  const a = authorisationSchema.parse(req.body);

  await insertAuthorisation({
    projectId: row.id,
    approverName: a.approverName,
    approverEmail: a.approverEmail || null,
    environment: row.environment,
    validFrom: a.validFrom,
    validTo: a.validTo,
    scopeNote: a.scopeNote,
    createdBy: user.id,
  });
  await touchProject(row.id);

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
