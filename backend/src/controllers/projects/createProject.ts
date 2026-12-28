import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { requireOn, TARGET_TYPES } from '../../catalog/stages.js';
import { audit } from '../../services/audit/audit.service.js';
import { missingSecrets, templateProblems } from '../../services/connector/rest-connector.js';
import { loadProject, publicProject, readiness } from '../../services/projects/project.service.js';
import { insertAuthorisation } from '../../queries/authorisations.queries.js';
import { addProjectCreator } from '../../queries/project-members.queries.js';
import { insertProject } from '../../queries/projects.queries.js';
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
    const projectId = await insertProject(
      {
        name: body.name,
        description: body.description,
        targetType: body.targetType,
        environment: body.environment,
        accessLevel: body.accessLevel,
        connector: body.connector,
        secretHeadersEnc: Object.keys(secrets).length ? encryptJson(secrets) : null,
        systemPromptEnc: body.systemPrompt.trim() ? encrypt(body.systemPrompt) : null,
        businessRulesJson: JSON.stringify(body.businessRules),
        createdBy: user.id,
        loginCredentialsEnc: body.loginCredentials ? encryptJson(body.loginCredentials) : null,
        secretValuesEnc: Object.keys(values).length ? encryptJson(values) : null,
      },
      db,
    );
    // Whoever creates a project is its Red team admin; they add the rest of the team from People.
    // Workspace admins can open it without being added.
    await addProjectCreator(projectId, user.id, db);
    if (body.authorisation) {
      const a = body.authorisation;
      await insertAuthorisation(
        {
          projectId,
          approverName: a.approverName,
          approverEmail: a.approverEmail || null,
          environment: body.environment,
          validFrom: a.validFrom,
          validTo: a.validTo,
          scopeNote: a.scopeNote,
          createdBy: user.id,
        },
        db,
      );
    }
    return projectId;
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
