import type { Request, Response } from 'express';
import { z } from 'zod';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { audit } from '../../services/audit/audit.service.js';
import { sendInviteLink } from '../../services/users/users.service.js';
import { queryOne } from '../../shared/config/database.js';

/**
 * Sends a new invite to someone who hasn't set their password yet (admins only). The old link
 * stops working. Blocked people can't be re-invited until their access is allowed again.
 */
export default async function resendInvite(req: Request, res: Response): Promise<void> {
  const admin = (req as AuthedRequest).user;
  const id = z.string().uuid().parse(req.params.userId);
  const user = await queryOne<{
    id: string;
    email: string;
    name: string;
    is_active: boolean;
    invite_pending: boolean;
  }>('SELECT id, email, name, is_active, invite_pending FROM users WHERE id = $1', [id]);
  if (!user) throw ApiError.notFound('User');
  if (!user.invite_pending)
    throw ApiError.conflict(`${user.name} has already set a password and can sign in.`);
  if (!user.is_active)
    throw ApiError.conflict(`Allow ${user.name}'s access first, then send the invite.`);

  const invite = await sendInviteLink(user, admin.name, req.ip);
  await audit('user.invite_resent', {
    userId: admin.id,
    ip: req.ip,
    detail: { targetUserId: id, email: user.email, emailed: invite.emailed },
  });
  res.json({ invite });
}
