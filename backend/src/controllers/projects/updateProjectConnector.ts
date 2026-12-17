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
import { query } from '../../shared/config/database.js';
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
  await query(
    `UPDATE projects SET connector = $2,
       secret_headers_enc = CASE WHEN $3::boolean THEN $4 ELSE secret_headers_enc END,
       login_credentials_enc = CASE WHEN $5::boolean THEN $6 ELSE login_credentials_enc END,
       secret_values_enc = CASE WHEN $7::boolean THEN $8 ELSE secret_values_enc END,
       connection_status = 'untested', connection_message = NULL, connection_checked_at = NULL, updated_at = now()
     WHERE id = $1`,
    [
      row.id,
      b.connector,
      secrets !== undefined,
      secrets && Object.keys(secrets).length ? encryptJson(secrets) : null,
      b.loginCredentials !== undefined,
      b.loginCredentials ? encryptJson(b.loginCredentials) : null,
      values !== undefined,
      values && Object.keys(values).length ? encryptJson(values) : null,
    ],
  );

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
