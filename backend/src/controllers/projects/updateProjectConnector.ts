import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { audit } from '../../services/audit/audit.service.js';
import { templateProblems } from '../../services/connector/rest-connector.js';
import {
  assertEditable,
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
  const problems = templateProblems(b.connector);
  if (problems.length) throw ApiError.badRequest(problems.join(' '));

  const secrets = b.secretHeaders ? cleanSecrets(b.secretHeaders) : undefined;
  await query(
    `UPDATE projects SET connector = $2,
       secret_headers_enc = CASE WHEN $3::boolean THEN $4 ELSE secret_headers_enc END,
       login_credentials_enc = CASE WHEN $5::boolean THEN $6 ELSE login_credentials_enc END,
       connection_status = 'untested', connection_message = NULL, connection_checked_at = NULL, updated_at = now()
     WHERE id = $1`,
    [
      row.id,
      b.connector,
      secrets !== undefined,
      secrets && Object.keys(secrets).length ? encryptJson(secrets) : null,
      b.loginCredentials !== undefined,
      b.loginCredentials ? encryptJson(b.loginCredentials) : null,
    ],
  );

  await audit('project.connector_updated', {
    userId: user.id,
    projectId: row.id,
    ip: req.ip,
    detail: {
      url: b.connector.url,
      secretsChanged: secrets !== undefined,
      loginChanged: b.loginCredentials !== undefined,
    },
  });
  const next = await loadProject(row.id, user.id);
  res.json({ project: publicProject(next), readiness: await readiness(next) });
}
