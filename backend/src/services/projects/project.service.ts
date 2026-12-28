import { z } from 'zod';

import type { ProjectContext } from '../../agents/types.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import {
  type AuthorisationRow,
  findLatestAuthorisation,
} from '../../queries/authorisations.queries.js';
import {
  findProjectById,
  findProjectForMember,
  listProjectsForMember,
  type ProjectRow,
} from '../../queries/projects.queries.js';
import { decrypt, decryptJson } from '../../shared/utils/encryption.js';
import { connectorSchema, type LoginCredentials } from '../connector/rest-connector.js';

export type { AuthorisationRow, ProjectRow };
export { ACCESSIBLE_PROJECT_IDS } from '../../queries/projects.queries.js';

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
  const row = await findProjectForMember(projectId, userId);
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
  return findProjectById(projectId);
}

// ------------------------------------------------------------------ authorisation

export async function latestAuthorisation(projectId: string): Promise<AuthorisationRow | null> {
  return findLatestAuthorisation(projectId);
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
  return listProjectsForMember(userId);
}
