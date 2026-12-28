import { emailEnabled, sendInvite } from '../email/email.service.js';
import { INVITE_LINK_DAYS, issuePasswordLink } from './password-reset.service.js';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';

import {
  listUserProjectMentions,
  type ProjectRole,
  upsertProjectMember,
} from '../../queries/project-members.queries.js';
import { revokeUserSessions } from '../../queries/sessions.queries.js';
import { insertInvitedUser, type WorkspaceRole } from '../../queries/users.queries.js';

/**
 * Workspace role. admin: monitors the workspace and invites Red team admins; no access inside
 * projects. red_team_admin: may create projects. member: works only on projects they're added to.
 */
export type { WorkspaceRole };
/** Role inside one project. */
export type { ProjectRole };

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
  return insertInvitedUser({ ...v, passwordHash: unusable });
}

/** Adds someone to a project, or changes their role there if they're already on it. */
export async function addToProject(
  projectId: string,
  userId: string,
  role: ProjectRole,
  addedBy: string,
): Promise<void> {
  await upsertProjectMember(projectId, userId, role, addedBy);
}

/** Signs a user out everywhere, optionally keeping one session (the one making the change). */
export async function revokeSessions(userId: string, keep?: string): Promise<number> {
  return revokeUserSessions(userId, keep);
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
  const projects = await listUserProjectMentions(user.id);
  const emailed =
    emailEnabled() &&
    (await sendInvite(user.email, user.name, invitedBy, link, INVITE_LINK_DAYS, projects));
  return emailed
    ? { emailed, expiresInDays: INVITE_LINK_DAYS }
    : { emailed, link, expiresInDays: INVITE_LINK_DAYS };
}
