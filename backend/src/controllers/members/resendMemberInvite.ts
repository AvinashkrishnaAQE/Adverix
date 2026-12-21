import type { Request, Response } from 'express';
import { z } from 'zod';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { audit } from '../../services/audit/audit.service.js';
import { memberRole } from '../../services/projects/members.service.js';
import { assertRedTeamAdmin, loadProject } from '../../services/projects/project.service.js';
import { sendInviteLink } from '../../services/users/users.service.js';
import { queryOne } from '../../shared/config/database.js';

/**
 * Sends a new invite to someone on the project who hasn't set their password yet (Red team admins
 * only). The old link stops working. Recorded in the project's own audit log.
 */
export default async function resendMemberInvite(req: Request, res: Response): Promise<void> {
  const admin = (req as AuthedRequest).user;
  const p = await loadProject(req.params.projectId, admin.id);
  assertRedTeamAdmin(p);
  if (p.archived_at) throw ApiError.conflict('Restore the project before inviting people.');
  const userId = z.string().uuid().parse(req.params.userId);
  if (!(await memberRole(p.id, userId))) throw ApiError.notFound('Person on this project');

  const user = await queryOne<{
    id: string;
    email: string;
    name: string;
    is_active: boolean;
    invite_pending: boolean;
  }>('SELECT id, email, name, is_active, invite_pending FROM users WHERE id = $1', [userId]);
  if (!user) throw ApiError.notFound('Person on this project');
  if (!user.invite_pending)
    throw ApiError.conflict(`${user.name} has already set a password and can sign in.`);
  if (!user.is_active)
    throw ApiError.conflict(`${user.name}'s access is blocked. Ask a workspace admin to allow it.`);

  const invite = await sendInviteLink(user, admin.name, req.ip);
  await audit('project.member_invite_resent', {
    userId: admin.id,
    projectId: p.id,
    ip: req.ip,
    detail: { targetUserId: userId, email: user.email, emailed: invite.emailed },
  });
  res.json({ invite });
}
