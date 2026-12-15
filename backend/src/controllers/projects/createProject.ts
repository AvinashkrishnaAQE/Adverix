import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { requireOn, TARGET_TYPES } from '../../catalog/stages.js';
import { audit } from '../../services/audit/audit.service.js';
import { templateProblems } from '../../services/connector/rest-connector.js';
import { loadProject, publicProject, readiness } from '../../services/projects/project.service.js';
import { withTransaction } from '../../shared/config/database.js';
import { encrypt, encryptJson } from '../../shared/utils/encryption.js';
import { cleanSecrets, createProjectSchema } from '../../validators/projects.validators.js';

export default async function createProject(req: Request, res: Response): Promise<void> {
  const user = (req as AuthedRequest).user;
  const body = createProjectSchema.parse(req.body);
  requireOn(TARGET_TYPES, body.targetType, 'target type');
  const problems = templateProblems(body.connector);
  if (problems.length) throw ApiError.badRequest(problems.join(' '));
  const secrets = cleanSecrets(body.secretHeaders);

  const id = await withTransaction(async (db) => {
    const p = (
      await db.query<{ id: string }>(
        `INSERT INTO projects (name, description, target_type, environment, access_level, connector,
           secret_headers_enc, system_prompt_enc, business_rules, created_by, login_credentials_enc)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
        [
          body.name,
          body.description,
          body.targetType,
          body.environment,
          body.accessLevel,
          body.connector,
          Object.keys(secrets).length ? encryptJson(secrets) : null,
          body.systemPrompt.trim() ? encrypt(body.systemPrompt) : null,
          JSON.stringify(body.businessRules),
          user.id,
          body.loginCredentials ? encryptJson(body.loginCredentials) : null,
        ],
      )
    ).rows[0];
    await db.query(
      "INSERT INTO project_members (project_id, user_id, role) VALUES ($1, $2, 'owner')",
      [p.id, user.id],
    );
    // Every user sees every project; what they may do follows their role.
    await db.query(
      `INSERT INTO project_members (project_id, user_id, role)
       SELECT $1, u.id, CASE u.role WHEN 'admin' THEN 'owner' WHEN 'tester' THEN 'editor' ELSE 'viewer' END
       FROM users u WHERE u.is_active AND u.id <> $2
       ON CONFLICT (project_id, user_id) DO NOTHING`,
      [p.id, user.id],
    );
    if (body.authorisation) {
      const a = body.authorisation;
      await db.query(
        `INSERT INTO authorisations (project_id, approver_name, approver_email, environment, valid_from, valid_to, scope_note, confirmed, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,true,$8)`,
        [
          p.id,
          a.approverName,
          a.approverEmail || null,
          body.environment,
          a.validFrom,
          a.validTo,
          a.scopeNote,
          user.id,
        ],
      );
    }
    return p.id;
  });

  await audit('project.created', {
    userId: user.id,
    projectId: id,
    ip: req.ip,
    detail: { name: body.name },
  });
  const row = await loadProject(id, user.id);
  res.status(201).json({ project: publicProject(row), readiness: await readiness(row) });
}
