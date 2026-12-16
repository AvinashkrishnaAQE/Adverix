import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { audit } from '../../services/audit/audit.service.js';
import {
  addToProject,
  createInvitedUser,
  sendInviteLink,
} from '../../services/users/users.service.js';
import { query, queryOne } from '../../shared/config/database.js';
import { createUserSchema } from '../../validators/accounts.validators.js';

/**
 * Adds someone to Adverix (workspace admins only) and invites them by email with a one-use "set
 * your password" link (7 days). They can be put on projects straight away, with a role in each;
 * the invite names those projects. If the email can't go out, the link comes back for the admin.
 */
export default async function createUser(req: Request, res: Response): Promise<void> {
  const admin = (req as AuthedRequest).user;
  const body = createUserSchema.parse(req.body);
  const exists = await queryOne('SELECT 1 FROM users WHERE email = $1', [body.email]);
  if (exists) throw ApiError.conflict('Someone with that email already has an account.');

  const ids = [...new Set(body.projects.map((p) => p.projectId))];
  const found = ids.length
    ? await query<{ id: string }>(
        'SELECT id FROM projects WHERE id = ANY($1::uuid[]) AND archived_at IS NULL',
        [ids],
      )
    : [];
  if (found.length !== ids.length)
    throw ApiError.badRequest('One of the chosen projects no longer exists or is archived.');

  const user = await createInvitedUser(body);
  for (const p of body.projects) await addToProject(p.projectId, user.id, p.role, admin.id);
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
      role: body.role,
      projects: body.projects.length,
      emailed: invite.emailed,
    },
  });
  res.status(201).json({
    user: {
      id: user.id,
      email: body.email,
      name: body.name,
      role: body.role,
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
