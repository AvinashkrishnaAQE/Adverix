import crypto from 'node:crypto';

import { query } from '../../shared/config/database.js';

export type Role = 'admin' | 'tester' | 'viewer';

/** Every user sees every project; what they may do there follows their workspace role. */
export const MEMBER_ROLE: Record<Role, 'owner' | 'editor' | 'viewer'> = {
  admin: 'owner',
  tester: 'editor',
  viewer: 'viewer',
};

// No look-alike characters (0/O, 1/l/I), so a password read aloud or copied by hand survives.
const ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** A one-time password like "kP7m-x2Qa-Rt9c-WbN4": 16 random characters, about 92 bits. */
export function temporaryPassword(): string {
  const bytes = crypto.randomBytes(16);
  const chars = [...bytes].map((b) => ALPHABET[b % ALPHABET.length]);
  return [0, 4, 8, 12].map((i) => chars.slice(i, i + 4).join('')).join('-');
}

/** Makes the user a member of every project, with the member role matching their role. */
export async function joinAllProjects(userId: string, role: Role): Promise<void> {
  await query(
    `INSERT INTO project_members (project_id, user_id, role)
     SELECT p.id, $1, $2 FROM projects p
     ON CONFLICT (project_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
    [userId, MEMBER_ROLE[role]],
  );
}

/** Signs a user out everywhere, optionally keeping one session (the one making the change). */
export async function revokeSessions(userId: string, keep?: string): Promise<number> {
  const rows = await query<{ id: string }>(
    `UPDATE sessions SET revoked_at = now()
     WHERE user_id = $1 AND revoked_at IS NULL AND ($2::uuid IS NULL OR id <> $2::uuid)
     RETURNING id`,
    [userId, keep ?? null],
  );
  return rows.length;
}
