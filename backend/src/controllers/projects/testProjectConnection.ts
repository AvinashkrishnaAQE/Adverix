import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { audit } from '../../services/audit/audit.service.js';
import { testConnection } from '../../services/projects/connection-test.js';
import {
  assertCanWork,
  contextFor,
  loadProject,
  type ProjectRow,
} from '../../services/projects/project.service.js';
import { query } from '../../shared/config/database.js';
import { cleanSecrets, testConnectionSchema } from '../../validators/projects.validators.js';

/** Tests a connector before a project exists (wizard), or a stored one (projectId given). */
export default async function testProjectConnection(req: Request, res: Response): Promise<void> {
  const user = (req as AuthedRequest).user;
  const body = testConnectionSchema.parse(req.body);
  let row: ProjectRow | null = null;
  let connector = body.connector;
  let secrets = body.secretHeaders ? cleanSecrets(body.secretHeaders) : undefined;
  let values = body.secretValues ? cleanSecrets(body.secretValues) : undefined;
  let login = body.loginCredentials ?? undefined;
  if (body.projectId) {
    row = await loadProject(body.projectId, user.id);
    assertCanWork(row);
    const ctx = contextFor(row);
    connector ??= ctx.connector;
    secrets ??= ctx.secretHeaders;
    values ??= ctx.secretValues;
    login ??= ctx.loginCredentials ?? undefined;
  }
  if (!connector) throw ApiError.badRequest('Send a connector or a projectId.');
  // Testing before a project exists is part of creating one, so it's for Red team admins only.
  if (!row && user.role !== 'red_team_admin')
    throw ApiError.forbidden('Only Red team admins can create projects.');

  const result = await testConnection(
    connector,
    { headers: secrets ?? {}, login, values: values ?? {} },
    body.prompt,
  );

  // Only a test of the stored connector updates the project's connection status.
  if (row && !body.connector) {
    const message = result.ok
      ? `HTTP ${result.status} in ${result.latencyMs} ms`
      : (result.error ?? result.problems.join(' ')).slice(0, 500);
    await query(
      'UPDATE projects SET connection_status = $2, connection_message = $3, connection_checked_at = now() WHERE id = $1',
      [row.id, result.ok ? 'ok' : 'failed', message],
    );
    await audit('project.connection_tested', {
      userId: user.id,
      projectId: row.id,
      ip: req.ip,
      detail: { ok: result.ok, status: result.status },
    });
  }
  res.json(result);
}
