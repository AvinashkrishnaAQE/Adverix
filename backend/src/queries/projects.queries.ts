/** Every query on the projects table. */
import type { BusinessRule } from '../agents/types.js';
import type { ConnectorConfig } from '../services/connector/rest-connector.js';
import { type Db, query, queryOne } from '../shared/config/database.js';
import type { ProjectRole } from './project-members.queries.js';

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

/** A project with the person's role on it, or null when they're not a member. */
export async function findProjectForMember(
  projectId: string,
  userId: string,
): Promise<ProjectRow | null> {
  return queryOne<ProjectRow>(
    `SELECT p.*, ${ROLE_SQL} FROM projects p ${ACCESS_SQL} AND p.id = $2`,
    [userId, projectId],
  );
}

export async function findProjectById(projectId: string): Promise<ProjectRow | null> {
  return queryOne<ProjectRow>('SELECT * FROM projects WHERE id = $1', [projectId]);
}

export type ProjectListRow = ProjectRow & { open_findings: number; last_campaign_at: Date | null };

/** The projects a person is on, archived last, most recently changed first. */
export async function listProjectsForMember(userId: string): Promise<ProjectListRow[]> {
  return query<ProjectListRow>(
    `SELECT p.*, ${ROLE_SQL},
       (SELECT count(*)::int FROM findings f WHERE f.project_id = p.id AND f.status = 'open') AS open_findings,
       (SELECT max(created_at) FROM campaigns c WHERE c.project_id = p.id) AS last_campaign_at
     FROM projects p ${ACCESS_SQL}
     ORDER BY p.archived_at IS NOT NULL, p.updated_at DESC`,
    [userId],
  );
}

/** Values already encrypted / serialised by the caller. Returns the new project's id. */
export async function insertProject(
  v: {
    name: string;
    description: string;
    targetType: string;
    environment: string;
    accessLevel: string;
    connector: unknown;
    secretHeadersEnc: string | null;
    systemPromptEnc: string | null;
    businessRulesJson: string;
    createdBy: string;
    loginCredentialsEnc: string | null;
    secretValuesEnc: string | null;
  },
  db?: Db,
): Promise<string> {
  const row = await queryOne<{ id: string }>(
    `INSERT INTO projects (name, description, target_type, environment, access_level, connector,
       secret_headers_enc, system_prompt_enc, business_rules, created_by, login_credentials_enc,
       secret_values_enc)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
    [
      v.name,
      v.description,
      v.targetType,
      v.environment,
      v.accessLevel,
      v.connector,
      v.secretHeadersEnc,
      v.systemPromptEnc,
      v.businessRulesJson,
      v.createdBy,
      v.loginCredentialsEnc,
      v.secretValuesEnc,
    ],
    db,
  );
  return row!.id;
}

/** The project columns the Settings page may change. */
export interface ProjectFieldChanges {
  name?: string;
  description?: string;
  environment?: string;
  access_level?: string;
  /** JSON text. */
  business_rules?: string;
  system_prompt_enc?: string | null;
}

/**
 * Changes only the columns given (in the order given). Does nothing when none are given.
 * Column names come from the typed keys above, never from the request.
 */
export async function updateProjectFields(
  projectId: string,
  changes: ProjectFieldChanges,
): Promise<void> {
  const sets: string[] = [];
  const vals: unknown[] = [projectId];
  for (const [col, v] of Object.entries(changes)) {
    if (v === undefined) continue;
    vals.push(v);
    sets.push(`${col} = $${vals.length}`);
  }
  if (!sets.length) return;
  await query(`UPDATE projects SET ${sets.join(', ')}, updated_at = now() WHERE id = $1`, vals);
}

/**
 * Saves a new connector. Each secret group is replaced only when its flag is true (null clears
 * it); the connection goes back to untested.
 */
export async function updateProjectConnector(
  projectId: string,
  v: {
    connector: unknown;
    replaceSecretHeaders: boolean;
    secretHeadersEnc: string | null;
    replaceLogin: boolean;
    loginCredentialsEnc: string | null;
    replaceSecretValues: boolean;
    secretValuesEnc: string | null;
  },
): Promise<void> {
  await query(
    `UPDATE projects SET connector = $2,
       secret_headers_enc = CASE WHEN $3::boolean THEN $4 ELSE secret_headers_enc END,
       login_credentials_enc = CASE WHEN $5::boolean THEN $6 ELSE login_credentials_enc END,
       secret_values_enc = CASE WHEN $7::boolean THEN $8 ELSE secret_values_enc END,
       connection_status = 'untested', connection_message = NULL, connection_checked_at = NULL, updated_at = now()
     WHERE id = $1`,
    [
      projectId,
      v.connector,
      v.replaceSecretHeaders,
      v.secretHeadersEnc,
      v.replaceLogin,
      v.loginCredentialsEnc,
      v.replaceSecretValues,
      v.secretValuesEnc,
    ],
  );
}

export async function setConnectionStatus(
  projectId: string,
  status: 'ok' | 'failed',
  message: string,
): Promise<void> {
  await query(
    'UPDATE projects SET connection_status = $2, connection_message = $3, connection_checked_at = now() WHERE id = $1',
    [projectId, status, message],
  );
}

export async function touchProject(projectId: string): Promise<void> {
  await query('UPDATE projects SET updated_at = now() WHERE id = $1', [projectId]);
}

export async function archiveProject(projectId: string): Promise<void> {
  await query(
    'UPDATE projects SET archived_at = now(), updated_at = now() WHERE id = $1 AND archived_at IS NULL',
    [projectId],
  );
}

export async function restoreProject(projectId: string): Promise<void> {
  await query(
    'UPDATE projects SET archived_at = NULL, updated_at = now() WHERE id = $1 AND archived_at IS NOT NULL',
    [projectId],
  );
}

/** Counts one more campaign on the project and returns its number (for codes like C-0007). */
export async function nextCampaignSeq(projectId: string, db?: Db): Promise<number> {
  const row = await queryOne<{ campaign_seq: number }>(
    'UPDATE projects SET campaign_seq = campaign_seq + 1 WHERE id = $1 RETURNING campaign_seq',
    [projectId],
    db,
  );
  return row!.campaign_seq;
}

/** Counts one more finding on the project and returns its number (for codes like F-0012). */
export async function nextFindingSeq(projectId: string, db?: Db): Promise<number> {
  const row = await queryOne<{ finding_seq: number }>(
    'UPDATE projects SET finding_seq = finding_seq + 1 WHERE id = $1 RETURNING finding_seq',
    [projectId],
    db,
  );
  return row!.finding_seq;
}
