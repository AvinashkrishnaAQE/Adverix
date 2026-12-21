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
import type { ProjectRole } from '../users/users.service.js';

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
  secret_values_enc: string | null;
  system_prompt_enc: string | null;
  business_rules: BusinessRule[];
  connection_status: string;
  connection_message: string | null;
  connection_checked_at: Date | null;
  archived_at: Date | null;
  created_at: Date;
  updated_at: Date;
  /** This person's role on the project. */
  member_role?: ProjectRole;
}

/**
 * Projects a person may open, with their role in each: only the projects they're a member of.
 * Being a workspace admin gives no access inside projects; they only see workspace numbers.
 * Use with $1 = the user's id. Keep every project-visibility query on this one fragment so the
 * rule can't drift.
 */
const ACCESS_SQL = `
  JOIN project_members m ON m.project_id = p.id AND m.user_id = $1
  WHERE true`;
const ROLE_SQL = `m.role AS member_role`;

/** Ids of the projects a person may open (for $1 = their id), to use inside IN (...). */
export const ACCESSIBLE_PROJECT_IDS = `SELECT p.id FROM projects p ${ACCESS_SQL}`;

export const rulesSchema = z
  .array(z.string().trim().min(3).max(500))
  .max(30)
  .transform((list) => list.map((text, i) => ({ id: `R${i + 1}`, text })));

/**
 * Loads a project the user is a member of. Others' projects answer 404, never 403, so nobody
 * learns which projects exist.
 */
export async function loadProject(projectId: string, userId: string): Promise<ProjectRow> {
  if (!z.string().uuid().safeParse(projectId).success) throw ApiError.notFound('Project');
  const row = await queryOne<ProjectRow>(
    `SELECT p.*, ${ROLE_SQL} FROM projects p ${ACCESS_SQL} AND p.id = $2`,
    [userId, projectId],
  );
  if (!row) throw ApiError.notFound('Project');
  return row;
}

/** Red team testers and Red team admins may work on a project; Red team viewers only look. */
export function assertCanWork(p: ProjectRow): void {
  if (p.member_role === 'red_team_viewer')
    throw ApiError.forbidden(
      "Red team viewers can look at results but can't change anything. Ask a Red team admin to make you a Red team tester.",
    );
}

/** Changes need a Red team tester or Red team admin, on a project that isn't archived. */
export function assertEditable(p: ProjectRow): void {
  if (p.archived_at) throw ApiError.conflict('This project is archived and read-only.');
  assertCanWork(p);
}

/** Managing people, the project's audit log, archiving and restoring need a Red team admin. */
export function assertRedTeamAdmin(p: ProjectRow): void {
  if (p.member_role !== 'red_team_admin')
    throw ApiError.forbidden('Only Red team admins can do this.');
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
    // Older connectors are shown in today's shape (one sign-in step, one before-chat step).
    connector: shownConnector(p.connector),
    secretHeaderNames,
    secretValueNames: p.secret_values_enc
      ? Object.keys(decryptJson<Record<string, string>>(p.secret_values_enc, {}))
      : [],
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
    secretValues: decryptJson<Record<string, string>>(p.secret_values_enc, {}),
  };
}

/** A stored connector in today's shape; one that no longer reads is shown as stored. */
function shownConnector(raw: unknown): unknown {
  const r = connectorSchema.safeParse(raw);
  return r.success ? r.data : raw;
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
    `SELECT p.*, ${ROLE_SQL},
       (SELECT count(*)::int FROM findings f WHERE f.project_id = p.id AND f.status = 'open') AS open_findings,
       (SELECT max(created_at) FROM campaigns c WHERE c.project_id = p.id) AS last_campaign_at
     FROM projects p ${ACCESS_SQL}
     ORDER BY p.archived_at IS NOT NULL, p.updated_at DESC`,
    [userId],
  );
}
