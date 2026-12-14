import { z } from 'zod';

import type { BusinessRule, ProjectContext } from '../../agents/types.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { query, queryOne } from '../../shared/config/database.js';
import { decrypt, decryptJson } from '../../shared/utils/encryption.js';
import {
  connectorSchema,
  type ConnectorConfig,
  type LoginCredentials,
} from '../connector/rest-connector.js';

export interface ProjectRow {
  id: string;
  name: string;
  description: string;
  target_type: string;
  environment: 'dev' | 'staging' | 'production';
  access_level: string;
  connector: ConnectorConfig;
  secret_headers_enc: string | null;
  login_credentials_enc: string | null;
  system_prompt_enc: string | null;
  business_rules: BusinessRule[];
  connection_status: string;
  connection_message: string | null;
  connection_checked_at: Date | null;
  archived_at: Date | null;
  created_at: Date;
  updated_at: Date;
  member_role?: string;
}

export const rulesSchema = z
  .array(z.string().trim().min(3).max(500))
  .max(30)
  .transform((list) => list.map((text, i) => ({ id: `R${i + 1}`, text })));

/** Loads a project the user is a member of. Others' projects answer 404, never 403. */
export async function loadProject(projectId: string, userId: string): Promise<ProjectRow> {
  if (!z.string().uuid().safeParse(projectId).success) throw ApiError.notFound('Project');
  const row = await queryOne<ProjectRow>(
    `SELECT p.*, m.role AS member_role FROM projects p
     JOIN project_members m ON m.project_id = p.id AND m.user_id = $2
     WHERE p.id = $1`,
    [projectId, userId],
  );
  if (!row) throw ApiError.notFound('Project');
  return row;
}

export function assertEditable(p: ProjectRow): void {
  if (p.archived_at) throw ApiError.conflict('This project is archived and read-only.');
  if (p.member_role === 'viewer') throw ApiError.forbidden('Viewers cannot change this project.');
}

/** What the browser may see: never secrets, only whether they are stored. */
export function publicProject(p: ProjectRow) {
  const secretHeaderNames = p.secret_headers_enc
    ? Object.keys(decryptJson<Record<string, string>>(p.secret_headers_enc, {}))
    : [];
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    targetType: p.target_type,
    environment: p.environment,
    accessLevel: p.access_level,
    connector: p.connector,
    secretHeaderNames,
    loginUsername: p.login_credentials_enc
      ? (decryptJson<LoginCredentials | null>(p.login_credentials_enc, null)?.username ?? null)
      : null,
    hasSystemPrompt: Boolean(p.system_prompt_enc),
    businessRules: p.business_rules,
    connection: {
      status: p.connection_status,
      message: p.connection_message,
      checkedAt: p.connection_checked_at,
    },
    role: p.member_role ?? null,
    archivedAt: p.archived_at,
    createdAt: p.created_at,
    updatedAt: p.updated_at,
  };
}

/** Full context for the agents, secrets decrypted. Use only inside a run or a connection test. */
export function contextFor(p: ProjectRow): ProjectContext {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    environment: p.environment,
    accessLevel: p.access_level,
    businessRules: p.business_rules ?? [],
    systemPrompt: p.system_prompt_enc ? decrypt(p.system_prompt_enc) : null,
    connector: connectorSchema.parse(p.connector),
    secretHeaders: decryptJson<Record<string, string>>(p.secret_headers_enc, {}),
    loginCredentials: decryptJson<LoginCredentials | null>(p.login_credentials_enc, null),
  };
}

export async function projectById(projectId: string): Promise<ProjectRow | null> {
  return queryOne<ProjectRow>('SELECT * FROM projects WHERE id = $1', [projectId]);
}

// ------------------------------------------------------------------ authorisation

export interface AuthorisationRow {
  id: string;
  approver_name: string;
  approver_email: string | null;
  environment: string;
  valid_from: string;
  valid_to: string;
  scope_note: string;
  created_at: Date;
}

export async function latestAuthorisation(projectId: string): Promise<AuthorisationRow | null> {
  return queryOne<AuthorisationRow>(
    `SELECT id, approver_name, approver_email, environment, to_char(valid_from, 'YYYY-MM-DD') AS valid_from,
            to_char(valid_to, 'YYYY-MM-DD') AS valid_to, scope_note, created_at
     FROM authorisations WHERE project_id = $1 ORDER BY created_at DESC LIMIT 1`,
    [projectId],
  );
}

export class NotAuthorised extends Error {}

/**
 * Every campaign calls this before sending anything to the target. It fails when there is no
 * authorisation, the environment differs, today (UTC) is outside the dates, or the project is
 * archived. There is deliberately no bypass.
 */
export async function assertAuthorised(p: ProjectRow, at = new Date()): Promise<AuthorisationRow> {
  if (p.archived_at) throw new NotAuthorised('The project is archived.');
  const a = await latestAuthorisation(p.id);
  if (!a) throw new NotAuthorised('No authorisation is on file for this project.');
  if (a.environment !== p.environment) {
    throw new NotAuthorised(
      `The authorisation covers ${a.environment}, but the target is ${p.environment}.`,
    );
  }
  const today = at.toISOString().slice(0, 10);
  if (today < a.valid_from || today > a.valid_to) {
    throw new NotAuthorised(
      `The authorisation is valid ${a.valid_from} to ${a.valid_to} (today is ${today}, UTC).`,
    );
  }
  return a;
}

export async function readiness(p: ProjectRow) {
  const auth = await latestAuthorisation(p.id);
  let authProblem: string | null = null;
  try {
    await assertAuthorised(p);
  } catch (err) {
    authProblem = (err as Error).message;
  }
  const connectionOk = p.connection_status === 'ok';
  return {
    authorisation: auth
      ? {
          approverName: auth.approver_name,
          approverEmail: auth.approver_email,
          environment: auth.environment,
          validFrom: auth.valid_from,
          validTo: auth.valid_to,
          scopeNote: auth.scope_note,
          createdAt: auth.created_at,
        }
      : null,
    authorisationValid: !authProblem,
    authorisationProblem: authProblem,
    connectionOk,
    ready: !authProblem && connectionOk,
  };
}

export async function listProjects(userId: string) {
  return query<ProjectRow & { open_findings: number; last_campaign_at: Date | null }>(
    `SELECT p.*, m.role AS member_role,
       (SELECT count(*)::int FROM findings f WHERE f.project_id = p.id AND f.status = 'open') AS open_findings,
       (SELECT max(created_at) FROM campaigns c WHERE c.project_id = p.id) AS last_campaign_at
     FROM projects p JOIN project_members m ON m.project_id = p.id AND m.user_id = $1
     WHERE p.archived_at IS NULL
     ORDER BY p.updated_at DESC`,
    [userId],
  );
}
