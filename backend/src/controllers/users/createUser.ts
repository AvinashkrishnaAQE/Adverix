import bcrypt from 'bcryptjs';
import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { audit } from '../../services/audit/audit.service.js';
import { joinAllProjects, temporaryPassword } from '../../services/users/users.service.js';
import { queryOne } from '../../shared/config/database.js';
import { createUserSchema } from '../../validators/accounts.validators.js';

/**
 * Adds a user with a one-time password, returned once here for the admin to share privately.
 * The new user must set their own password at first sign-in, and sees every project.
 */
export default async function createUser(req: Request, res: Response): Promise<void> {
  const admin = (req as AuthedRequest).user;
  const body = createUserSchema.parse(req.body);
  const exists = await queryOne('SELECT 1 FROM users WHERE email = $1', [body.email]);
  if (exists) throw ApiError.conflict('Someone with that email already has an account.');
  const password = temporaryPassword();
  const user = await queryOne<{ id: string; created_at: string }>(
    `INSERT INTO users (email, name, role, password_hash, must_change_password)
     VALUES ($1, $2, $3, $4, true) RETURNING id, created_at`,
    [body.email, body.name, body.role, await bcrypt.hash(password, 12)],
  );
  await joinAllProjects(user!.id, body.role);
  await audit('user.created', {
    userId: admin.id,
    ip: req.ip,
    detail: { targetUserId: user!.id, email: body.email, role: body.role },
  });
  res.status(201).json({
    user: {
      id: user!.id,
      email: body.email,
      name: body.name,
      role: body.role,
      isActive: true,
      mustChangePassword: true,
      lastLoginAt: null,
      createdAt: user!.created_at,
    },
    temporaryPassword: password,
  });
}
