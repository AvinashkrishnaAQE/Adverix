import { emailEnabled, sendInvite, type ProjectMention } from '../email/email.service.js';
import { INVITE_LINK_DAYS, issuePasswordLink } from './password-reset.service.js';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';

import { query, queryOne } from '../../shared/config/database.js';

/**
 * Workspace role. admin: monitors the workspace and invites Red team admins; no access inside
 * projects. red_team_admin: may create projects. member: works only on projects they're added to.
 */
export type WorkspaceRole = 'admin' | 'red_team_admin' | 'member';
/** Role inside one project. */
export type ProjectRole = 'red_team_admin' | 'red_team_tester' | 'red_team_viewer';

/**
 * Creates someone who was just invited. Nobody knows their password (a random one) until they
 * use the emailed link to choose their own.
 */
export async function createInvitedUser(v: {
  email: string;
  name: string;
  role: WorkspaceRole;
}): Promise<{ id: string; created_at: string }> {
  const unusable = await bcrypt.hash(crypto.randomBytes(32).toString('base64url'), 12);
  const row = await queryOne<{ id: string; created_at: string }>(
    `INSERT INTO users (email, name, role, password_hash, must_change_password, invite_pending)
     VALUES ($1, $2, $3, $4, false, true) RETURNING id, created_at`,
    [v.email, v.name, v.role, unusable],
  );
  return row!;
}

/** Adds someone to a project, or changes their role there if they're already on it. */
export async function addToProject(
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
 * Makes a fresh invite link (older ones stop working) and emails it, naming the projects they're
 * on. When email is off or the email fails, the link is returned for the admin to pass on.
 */
export async function sendInviteLink(
  user: { id: string; email: string; name: string },
  invitedBy: string,
  ip: string | undefined,
): Promise<InviteResult> {
  const link = await issuePasswordLink(user.id, 'invite', ip);
  const projects = await query<ProjectMention>(
    `SELECT p.name, m.role FROM project_members m JOIN projects p ON p.id = m.project_id
     WHERE m.user_id = $1 AND p.archived_at IS NULL ORDER BY p.name`,
    [user.id],
  );
  const emailed =
    emailEnabled() &&
    (await sendInvite(user.email, user.name, invitedBy, link, INVITE_LINK_DAYS, projects));
  return emailed
    ? { emailed, expiresInDays: INVITE_LINK_DAYS }
    : { emailed, link, expiresInDays: INVITE_LINK_DAYS };
}
