/** Every query on the sessions table (one row per signed-in device). */
import { query, queryOne } from '../shared/config/database.js';

export async function insertSession(v: {
  id: string;
  userId: string;
  /** Unix seconds, from the JWT's exp. */
  expiresAt: number;
  ip: string | null;
  userAgent: string;
}): Promise<void> {
  await query(
    `INSERT INTO sessions (id, user_id, expires_at, ip, user_agent)
     VALUES ($1, $2, to_timestamp($3), $4, $5)`,
    [v.id, v.userId, v.expiresAt, v.ip, v.userAgent],
  );
}

export interface SessionUserRow {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'red_team_admin' | 'member';
  is_active: boolean;
  must_change_password: boolean;
  last_seen_at: string;
}

/** The user behind a live session (not signed out, not expired), or null. */
export async function findSessionUser(
  sessionId: string,
  userId: string,
): Promise<SessionUserRow | null> {
  return queryOne<SessionUserRow>(
    `SELECT u.id, u.email, u.name, u.role, u.is_active, u.must_change_password, s.last_seen_at
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.id = $1 AND s.user_id = $2 AND s.revoked_at IS NULL AND s.expires_at > now()`,
    [sessionId, userId],
  );
}

export async function touchSession(sessionId: string): Promise<void> {
  await query('UPDATE sessions SET last_seen_at = now() WHERE id = $1', [sessionId]);
}

export interface ActiveSessionRow {
  id: string;
  created_at: string;
  last_seen_at: string;
  ip: string | null;
  user_agent: string | null;
}

export async function listActiveSessions(userId: string): Promise<ActiveSessionRow[]> {
  return query<ActiveSessionRow>(
    `SELECT id, created_at, last_seen_at, ip, user_agent FROM sessions
     WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now()
     ORDER BY last_seen_at DESC`,
    [userId],
  );
}

/** Signs out one session (this device's "Sign out"). */
export async function revokeSession(sessionId: string): Promise<void> {
  await query('UPDATE sessions SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL', [
    sessionId,
  ]);
}

/** Signs out one of a user's sessions; false when it was not theirs or already signed out. */
export async function revokeUserSession(sessionId: string, userId: string): Promise<boolean> {
  const rows = await query(
    `UPDATE sessions SET revoked_at = now()
     WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL RETURNING id`,
    [sessionId, userId],
  );
  return rows.length > 0;
}

/** Signs a user out everywhere, optionally keeping one session. Returns how many were signed out. */
export async function revokeUserSessions(userId: string, keep?: string): Promise<number> {
  const rows = await query<{ id: string }>(
    `UPDATE sessions SET revoked_at = now()
     WHERE user_id = $1 AND revoked_at IS NULL AND ($2::uuid IS NULL OR id <> $2::uuid)
     RETURNING id`,
    [userId, keep ?? null],
  );
  return rows.length;
}
