import { emailEnabled, sendInvite } from '../email/email.service.js';
import { INVITE_LINK_DAYS, issuePasswordLink } from './password-reset.service.js';
import { query } from '../../shared/config/database.js';

export type Role = 'admin' | 'tester' | 'viewer';

/** Every user sees every project; what they may do there follows their workspace role. */
export const MEMBER_ROLE: Record<Role, 'owner' | 'editor' | 'viewer'> = {
  admin: 'owner',
  tester: 'editor',
  viewer: 'viewer',
};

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

/** What the admin is told after inviting someone. The link is only given back when it wasn't emailed. */
export interface InviteResult {
  emailed: boolean;
  link?: string;
  expiresInDays: number;
}

/**
 * Makes a fresh invite link (older ones stop working) and emails it. When email is off or the
 * email fails, the link is returned for the admin to pass on themselves.
 */
export async function sendInviteLink(
  user: { id: string; email: string; name: string },
  invitedBy: string,
  ip: string | undefined,
): Promise<InviteResult> {
  const link = await issuePasswordLink(user.id, 'invite', ip);
  const emailed =
    emailEnabled() && (await sendInvite(user.email, user.name, invitedBy, link, INVITE_LINK_DAYS));
  return emailed
    ? { emailed, expiresInDays: INVITE_LINK_DAYS }
    : { emailed, link, expiresInDays: INVITE_LINK_DAYS };
}
