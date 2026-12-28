/** Every query on the project_members table (who is on which project, and their role there). */
import type { ProjectMention } from '../services/email/email.service.js';
import { query } from '../shared/config/database.js';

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
