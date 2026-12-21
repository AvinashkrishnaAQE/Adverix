import { query, queryOne } from '../../shared/config/database.js';
import type { ProjectRole } from '../users/users.service.js';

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
export async function listMembers(projectId: string): Promise<MemberRow[]> {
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

export function publicMember(m: MemberRow) {
  return {
    userId: m.user_id,
    name: m.name,
    email: m.email,
    role: m.role,
    isActive: m.is_active,
    invitePending: m.invite_pending,
    lastLoginAt: m.last_login_at,
    addedAt: m.created_at,
    addedByName: m.added_by_name,
  };
}

export async function memberRole(projectId: string, userId: string): Promise<ProjectRole | null> {
  const row = await queryOne<{ role: ProjectRole }>(
    'SELECT role FROM project_members WHERE project_id = $1 AND user_id = $2',
    [projectId, userId],
  );
  return row?.role ?? null;
}

/** A project always keeps at least one Red team admin of its own, besides workspace admins. */
export async function otherRedTeamAdmins(projectId: string, userId: string): Promise<number> {
  const row = await queryOne<{ n: number }>(
    `SELECT count(*)::int AS n FROM project_members m JOIN users u ON u.id = m.user_id
     WHERE m.project_id = $1 AND m.role = 'red_team_admin' AND m.user_id <> $2 AND u.is_active`,
    [projectId, userId],
  );
  return row?.n ?? 0;
}
