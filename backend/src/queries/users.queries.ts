/** Every query on the users table. */
import { type Db, query, queryOne } from '../shared/config/database.js';

export type WorkspaceRole = 'admin' | 'red_team_admin' | 'member';

export async function findPasswordHash(userId: string): Promise<string | null> {
  const row = await queryOne<{ password_hash: string }>(
    'SELECT password_hash FROM users WHERE id = $1',
    [userId],
  );
  return row?.password_hash ?? null;
}

/** Sets a new password the person chose; clears the one-time and invite flags. */
export async function setPassword(userId: string, passwordHash: string, db?: Db): Promise<void> {
  await query(
    `UPDATE users SET password_hash = $2, must_change_password = false, invite_pending = false,
       password_changed_at = now(), updated_at = now() WHERE id = $1`,
    [userId, passwordHash],
    db,
  );
}

export interface LoginUserRow {
  id: string;
  email: string;
  name: string;
  role: string;
  password_hash: string;
  is_active: boolean;
  must_change_password: boolean;
}

export async function findUserForLogin(email: string): Promise<LoginUserRow | null> {
  return queryOne<LoginUserRow>(
    'SELECT id, email, name, role, password_hash, is_active, must_change_password FROM users WHERE email = $1',
    [email],
  );
}

export async function markLogin(userId: string): Promise<void> {
  await query('UPDATE users SET last_login_at = now() WHERE id = $1', [userId]);
}

/** Case-insensitive lookup for "forgot password" (the email is already lower-cased). */
export async function findUserByEmailForReset(
  email: string,
): Promise<{ id: string; name: string; email: string; is_active: boolean } | null> {
  return queryOne('SELECT id, name, email, is_active FROM users WHERE lower(email) = $1', [email]);
}

export async function emailTaken(email: string): Promise<boolean> {
  return Boolean(await queryOne('SELECT 1 FROM users WHERE email = $1', [email]));
}

export async function insertInvitedUser(v: {
  email: string;
  name: string;
  role: WorkspaceRole;
  passwordHash: string;
}): Promise<{ id: string; created_at: string }> {
  const row = await queryOne<{ id: string; created_at: string }>(
    `INSERT INTO users (email, name, role, password_hash, must_change_password, invite_pending)
     VALUES ($1, $2, $3, $4, false, true) RETURNING id, created_at`,
    [v.email, v.name, v.role, v.passwordHash],
  );
  return row!;
}

export interface UserWithProjectsRow {
  id: string;
  email: string;
  name: string;
  role: string;
  is_active: boolean;
  must_change_password: boolean;
  invite_pending: boolean;
  last_login_at: string | null;
  created_at: string;
  projects: { id: string; name: string; role: string }[];
}

/** Everyone in the workspace with the (not archived) projects they're on. */
export async function listUsersWithProjects(): Promise<UserWithProjectsRow[]> {
  return query<UserWithProjectsRow>(
    `SELECT u.id, u.email, u.name, u.role, u.is_active, u.must_change_password, u.invite_pending,
       u.last_login_at, u.created_at,
       COALESCE(
         (SELECT json_agg(json_build_object('id', p.id, 'name', p.name, 'role', m.role)
                          ORDER BY lower(p.name))
          FROM project_members m JOIN projects p ON p.id = m.project_id
          WHERE m.user_id = u.id AND p.archived_at IS NULL),
         '[]'::json) AS projects
     FROM users u ORDER BY u.is_active DESC, u.role, lower(u.name)`,
  );
}

export async function findUserForInvite(userId: string): Promise<{
  id: string;
  email: string;
  name: string;
  is_active: boolean;
  invite_pending: boolean;
} | null> {
  return queryOne('SELECT id, email, name, is_active, invite_pending FROM users WHERE id = $1', [
    userId,
  ]);
}

export async function findUserForUpdate(
  userId: string,
): Promise<{ id: string; email: string; role: WorkspaceRole; is_active: boolean } | null> {
  return queryOne('SELECT id, email, role, is_active FROM users WHERE id = $1', [userId]);
}

export async function countOtherActiveAdmins(exceptUserId: string): Promise<number> {
  const row = await queryOne<{ n: number }>(
    "SELECT count(*)::int AS n FROM users WHERE role = 'admin' AND is_active AND id <> $1",
    [exceptUserId],
  );
  return row?.n ?? 0;
}

/** Changes only the fields given; null leaves a field as it is. */
export async function updateUserFields(
  userId: string,
  v: { name: string | null; role: WorkspaceRole | null; isActive: boolean | null },
): Promise<void> {
  await query(
    `UPDATE users SET name = COALESCE($2, name), role = COALESCE($3, role),
       is_active = COALESCE($4, is_active), updated_at = now() WHERE id = $1`,
    [userId, v.name, v.role, v.isActive],
  );
}

/** Exact-email lookup, for adding someone to a project. */
export async function findUserByEmail(
  email: string,
): Promise<{ id: string; name: string; email: string; is_active: boolean } | null> {
  return queryOne('SELECT id, name, email, is_active FROM users WHERE email = $1', [email]);
}

export async function findUserEmail(userId: string): Promise<string | null> {
  const row = await queryOne<{ email: string }>('SELECT email FROM users WHERE id = $1', [userId]);
  return row?.email ?? null;
}

// ------------------------------------------------------------------ workspace monitoring

/** People in the workspace: all, signed up, still invited, blocked. */
export async function countPeople(): Promise<{
  total: number;
  active: number;
  invited: number;
  blocked: number;
} | null> {
  return queryOne(
    `SELECT count(*)::int AS total,
       count(*) FILTER (WHERE is_active AND NOT invite_pending)::int AS active,
       count(*) FILTER (WHERE is_active AND invite_pending)::int AS invited,
       count(*) FILTER (WHERE NOT is_active)::int AS blocked
     FROM users`,
  );
}

export interface UserOverviewRow {
  id: string;
  name: string;
  role: WorkspaceRole;
  is_active: boolean;
  invite_pending: boolean;
  last_login_at: string | null;
  invited_at: string;
  projects: number;
}

/** Everyone, with when they were last invited and how many open projects they're on. */
export async function listUsersOverview(): Promise<UserOverviewRow[]> {
  return query<UserOverviewRow>(
    `SELECT u.id, u.name, u.role, u.is_active, u.invite_pending, u.last_login_at,
       COALESCE((SELECT max(r.created_at) FROM password_resets r
                 WHERE r.user_id = u.id AND r.purpose = 'invite'), u.created_at) AS invited_at,
       (SELECT count(*)::int FROM project_members m JOIN projects p ON p.id = m.project_id
        WHERE m.user_id = u.id AND p.archived_at IS NULL) AS projects
     FROM users u ORDER BY lower(u.name)`,
  );
}
