import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { audit } from '../../services/audit/audit.service.js';
import {
  assertEditable,
  loadProject,
  publicProject,
  readiness,
} from '../../services/projects/project.service.js';
import { type ProjectFieldChanges, updateProjectFields } from '../../queries/projects.queries.js';
import { encrypt } from '../../shared/utils/encryption.js';
import { updateProjectSchema } from '../../validators/projects.validators.js';

export default async function updateProject(req: Request, res: Response): Promise<void> {
  const user = (req as AuthedRequest).user;
  const row = await loadProject(req.params.projectId, user.id);
  assertEditable(row);
  const b = updateProjectSchema.parse(req.body);

  const changes: ProjectFieldChanges = {};
  if (b.name !== undefined) changes.name = b.name;
  if (b.description !== undefined) changes.description = b.description;
  if (b.environment !== undefined) changes.environment = b.environment;
  if (b.accessLevel !== undefined) changes.access_level = b.accessLevel;
  if (b.businessRules !== undefined) changes.business_rules = JSON.stringify(b.businessRules);
  if (b.systemPrompt !== undefined)
    changes.system_prompt_enc =
      b.systemPrompt && b.systemPrompt.trim() ? encrypt(b.systemPrompt) : null;
  await updateProjectFields(row.id, changes);

  await audit('project.updated', {
    userId: user.id,
    projectId: row.id,
    ip: req.ip,
    detail: {
      fields: Object.keys(b).filter((k) => (b as Record<string, unknown>)[k] !== undefined),
    },
  });
  const next = await loadProject(row.id, user.id);
  res.json({ project: publicProject(next), readiness: await readiness(next) });
}
