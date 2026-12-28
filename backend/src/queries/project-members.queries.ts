/** Every query on the project_members table (who is on which project, and their role there). */
import type { ProjectMention } from '../services/email/email.service.js';
import { type Db, query, queryOne } from '../shared/config/database.js';

export type ProjectRole = 'red_team_admin' | 'red_team_tester' | 'red_team_viewer';

/** Adds someone to a project, or changes their role there if they're already on it. */
export async function upsertProjectMember(
  projectId: string,
  userId: string,
  role: ProjectRole,
  addedBy: string,
): Promise<void> {
  await query(
    `INSERT INTO project_members (project_id, user_id, role, added_by) VALUES ($1, $2, $3, $4)
     ON CONFLICT (project_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
    [projectId, userId, role, addedBy],
  );
}

/** The (not archived) projects a user is on, with their role, for the invite email. */
export async function listUserProjectMentions(userId: string): Promise<ProjectMention[]> {
  return query<ProjectMention>(
    `SELECT p.name, m.role FROM project_members m JOIN projects p ON p.id = m.project_id
     WHERE m.user_id = $1 AND p.archived_at IS NULL ORDER BY p.name`,
    [userId],
  );
}

export interface MemberRow {
  user_id: string;
  name: string;
  email: string;
  role: ProjectRole;
  is_active: boolean;
  invite_pending: boolean;
  last_login_at: string | null;
  created_at: string;
  added_by_name: string | null;
}

/** Everyone on a project, Red team admins first. */
export async function listProjectMembers(projectId: string): Promise<MemberRow[]> {
  return query<MemberRow>(
    `SELECT m.user_id, u.name, u.email, m.role, u.is_active, u.invite_pending, u.last_login_at,
       m.created_at, a.name AS added_by_name
     FROM project_members m
     JOIN users u ON u.id = m.user_id
     LEFT JOIN users a ON a.id = m.added_by
     WHERE m.project_id = $1
     ORDER BY u.is_active DESC, CASE m.role WHEN 'red_team_admin' THEN 0 WHEN 'red_team_tester' THEN 1 ELSE 2 END,
       lower(u.name)`,
    [projectId],
  );
}

/** A person's role on a project, or null when they're not on it. */
export async function findMemberRole(
  projectId: string,
  userId: string,
): Promise<ProjectRole | null> {
  const row = await queryOne<{ role: ProjectRole }>(
    'SELECT role FROM project_members WHERE project_id = $1 AND user_id = $2',
    [projectId, userId],
  );
  return row?.role ?? null;
}

/** Who added a person to a project (null when unknown or not on it). */
export async function findMemberAddedBy(projectId: string, userId: string): Promise<string | null> {
  const row = await queryOne<{ added_by: string | null }>(
    'SELECT added_by FROM project_members WHERE project_id = $1 AND user_id = $2',
    [projectId, userId],
  );
  return row?.added_by ?? null;
}

/** Active Red team admins on a project other than this person. */
export async function countOtherRedTeamAdmins(projectId: string, userId: string): Promise<number> {
  const row = await queryOne<{ n: number }>(
    `SELECT count(*)::int AS n FROM project_members m JOIN users u ON u.id = m.user_id
     WHERE m.project_id = $1 AND m.role = 'red_team_admin' AND m.user_id <> $2 AND u.is_active`,
    [projectId, userId],
  );
  return row?.n ?? 0;
}

/** Makes the creator of a new project its Red team admin (they added themselves). */
export async function addProjectCreator(projectId: string, userId: string, db?: Db): Promise<void> {
  await query(
    "INSERT INTO project_members (project_id, user_id, role, added_by) VALUES ($1, $2, 'red_team_admin', $2)",
    [projectId, userId],
    db,
  );
}

export async function deleteProjectMember(projectId: string, userId: string): Promise<void> {
  await query('DELETE FROM project_members WHERE project_id = $1 AND user_id = $2', [
    projectId,
    userId,
  ]);
}
