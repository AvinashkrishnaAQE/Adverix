import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { audit } from '../../services/audit/audit.service.js';
import { missingSecrets, templateProblems } from '../../services/connector/rest-connector.js';
import {
  assertEditable,
  contextFor,
  loadProject,
  publicProject,
  readiness,
} from '../../services/projects/project.service.js';
import { updateProjectConnector as saveConnector } from '../../queries/projects.queries.js';
import { encryptJson } from '../../shared/utils/encryption.js';
import { cleanSecrets, updateConnectorSchema } from '../../validators/projects.validators.js';

export default async function updateProjectConnector(req: Request, res: Response): Promise<void> {
  const user = (req as AuthedRequest).user;
  const row = await loadProject(req.params.projectId, user.id);
  assertEditable(row);
  const b = updateConnectorSchema.parse(req.body);
  const secrets = b.secretHeaders ? cleanSecrets(b.secretHeaders) : undefined;
  const values = b.secretValues ? cleanSecrets(b.secretValues) : undefined;
  // What will be stored after this save: sent values replace, missing ones are kept.
  const stored = contextFor(row);
  const problems = [
    ...templateProblems(b.connector),
    ...missingSecrets(b.connector, {
      secretNames: Object.keys(values ?? stored.secretValues),
      hasLogin:
        b.loginCredentials !== undefined
          ? Boolean(b.loginCredentials)
          : Boolean(stored.loginCredentials),
    }),
  ];
  if (problems.length) throw ApiError.badRequest(problems.join(' '));
  await saveConnector(row.id, {
    connector: b.connector,
    replaceSecretHeaders: secrets !== undefined,
    secretHeadersEnc: secrets && Object.keys(secrets).length ? encryptJson(secrets) : null,
    replaceLogin: b.loginCredentials !== undefined,
    loginCredentialsEnc: b.loginCredentials ? encryptJson(b.loginCredentials) : null,
    replaceSecretValues: values !== undefined,
    secretValuesEnc: values && Object.keys(values).length ? encryptJson(values) : null,
  });

  await audit('project.connector_updated', {
    userId: user.id,
    projectId: row.id,
    ip: req.ip,
    detail: {
      url: b.connector.url,
      secretsChanged: secrets !== undefined,
      secretValuesChanged: values !== undefined,
      loginChanged: b.loginCredentials !== undefined,
    },
  });
  const next = await loadProject(row.id, user.id);
  res.json({ project: publicProject(next), readiness: await readiness(next) });
}
