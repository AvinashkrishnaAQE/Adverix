import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { audit } from '../../services/audit/audit.service.js';
import { joinAllProjects, sendInviteLink } from '../../services/users/users.service.js';
import { queryOne } from '../../shared/config/database.js';
import { createUserSchema } from '../../validators/accounts.validators.js';

/**
 * Adds a user and invites them by email with a one-use "set your password" link (7 days). Nobody
 * ever sees a password: until they use the link, the account has a random one no one knows. If
 * the email can't go out, the link comes back here for the admin to share. They see every project.
 */
export default async function createUser(req: Request, res: Response): Promise<void> {
  const admin = (req as AuthedRequest).user;
  const body = createUserSchema.parse(req.body);
  const exists = await queryOne('SELECT 1 FROM users WHERE email = $1', [body.email]);
  if (exists) throw ApiError.conflict('Someone with that email already has an account.');
  const unusable = await bcrypt.hash(crypto.randomBytes(32).toString('base64url'), 12);
  const user = await queryOne<{ id: string; created_at: string }>(
    `INSERT INTO users (email, name, role, password_hash, must_change_password, invite_pending)
     VALUES ($1, $2, $3, $4, false, true) RETURNING id, created_at`,
    [body.email, body.name, body.role, unusable],
  );
  await joinAllProjects(user!.id, body.role);
  const invite = await sendInviteLink(
    { id: user!.id, email: body.email, name: body.name },
    admin.name,
    req.ip,
  );
  await audit('user.created', {
    userId: admin.id,
    ip: req.ip,
    detail: { targetUserId: user!.id, email: body.email, role: body.role, emailed: invite.emailed },
  });
  res.status(201).json({
    user: {
      id: user!.id,
      email: body.email,
      name: body.name,
      role: body.role,
      isActive: true,
      mustChangePassword: false,
      invitePending: true,
      lastLoginAt: null,
      createdAt: user!.created_at,
    },
    invite,
  });
}
