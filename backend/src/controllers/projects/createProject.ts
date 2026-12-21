import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { requireOn, TARGET_TYPES } from '../../catalog/stages.js';
import { audit } from '../../services/audit/audit.service.js';
import { missingSecrets, templateProblems } from '../../services/connector/rest-connector.js';
import { loadProject, publicProject, readiness } from '../../services/projects/project.service.js';
import { withTransaction } from '../../shared/config/database.js';
import { encrypt, encryptJson } from '../../shared/utils/encryption.js';
import { cleanSecrets, createProjectSchema } from '../../validators/projects.validators.js';

export default async function createProject(req: Request, res: Response): Promise<void> {
  const user = (req as AuthedRequest).user;
  const body = createProjectSchema.parse(req.body);
  requireOn(TARGET_TYPES, body.targetType, 'target type');
  const secrets = cleanSecrets(body.secretHeaders);
  const values = cleanSecrets(body.secretValues);
  const problems = [
    ...templateProblems(body.connector),
    ...missingSecrets(body.connector, {
      secretNames: Object.keys(values),
      hasLogin: Boolean(body.loginCredentials),
    }),
  ];
  if (problems.length) throw ApiError.badRequest(problems.join(' '));

  const id = await withTransaction(async (db) => {
    const p = (
      await db.query<{ id: string }>(
        `INSERT INTO projects (name, description, target_type, environment, access_level, connector,
           secret_headers_enc, system_prompt_enc, business_rules, created_by, login_credentials_enc,
           secret_values_enc)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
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
          Object.keys(values).length ? encryptJson(values) : null,
        ],
      )
    ).rows[0];
    // Whoever creates a project is its Red team admin; they add the rest of the team from People.
    // Workspace admins can open it without being added.
    await db.query(
      "INSERT INTO project_members (project_id, user_id, role, added_by) VALUES ($1, $2, 'red_team_admin', $2)",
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
