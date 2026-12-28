import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { audit } from '../../services/audit/audit.service.js';
import { createInvitedUser, sendInviteLink } from '../../services/users/users.service.js';
import { emailTaken } from '../../queries/users.queries.js';
import { createUserSchema } from '../../validators/accounts.validators.js';

/**
 * Invites a Red team admin (workspace admins only): someone who may create projects and invite
 * their own team. The email holds a one-use "set your password" link (7 days). If it can't go
 * out, the link comes back for the admin to share.
 */
export default async function createUser(req: Request, res: Response): Promise<void> {
  const admin = (req as AuthedRequest).user;
  const body = createUserSchema.parse(req.body);
  if (await emailTaken(body.email))
    throw ApiError.conflict('Someone with that email already has an account.');

  const role = 'red_team_admin' as const;
  const user = await createInvitedUser({ ...body, role });
  const invite = await sendInviteLink(
    { id: user.id, email: body.email, name: body.name },
    admin.name,
    req.ip,
  );
  await audit('user.created', {
    userId: admin.id,
    ip: req.ip,
    detail: {
      targetUserId: user.id,
      email: body.email,
      role,
      emailed: invite.emailed,
    },
  });
  res.status(201).json({
    user: {
      id: user.id,
      email: body.email,
      name: body.name,
      role,
      isActive: true,
      mustChangePassword: false,
      invitePending: true,
      lastLoginAt: null,
      createdAt: user.created_at,
      projects: [],
    },
    invite,
  });
}
