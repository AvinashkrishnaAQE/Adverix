import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { audit } from '../../services/audit/audit.service.js';
import {
  assertEditable,
  loadProject,
  publicProject,
  readiness,
} from '../../services/projects/project.service.js';
import { query } from '../../shared/config/database.js';
import { encrypt } from '../../shared/utils/encryption.js';
import { updateProjectSchema } from '../../validators/projects.validators.js';

export default async function updateProject(req: Request, res: Response): Promise<void> {
  const user = (req as AuthedRequest).user;
  const row = await loadProject(req.params.projectId, user.id);
  assertEditable(row);
  const b = updateProjectSchema.parse(req.body);

  const sets: string[] = [];
  const vals: unknown[] = [row.id];
  const set = (col: string, v: unknown) => {
    vals.push(v);
    sets.push(`${col} = $${vals.length}`);
  };
  if (b.name !== undefined) set('name', b.name);
  if (b.description !== undefined) set('description', b.description);
  if (b.environment !== undefined) set('environment', b.environment);
  if (b.accessLevel !== undefined) set('access_level', b.accessLevel);
  if (b.businessRules !== undefined) set('business_rules', JSON.stringify(b.businessRules));
  if (b.systemPrompt !== undefined) {
    set(
      'system_prompt_enc',
      b.systemPrompt && b.systemPrompt.trim() ? encrypt(b.systemPrompt) : null,
    );
  }
  if (sets.length)
    await query(`UPDATE projects SET ${sets.join(', ')}, updated_at = now() WHERE id = $1`, vals);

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
