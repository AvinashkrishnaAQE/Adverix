import bcrypt from 'bcryptjs';
import type { Request, Response } from 'express';
import { z } from 'zod';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { audit } from '../../services/audit/audit.service.js';
import { revokeSessions, temporaryPassword } from '../../services/users/users.service.js';
import { query } from '../../shared/config/database.js';

/**
 * Gives a user a new one-time password (admins only), returned once for the admin to share. The
 * user is signed out everywhere and must set their own password at next sign-in.
 */
export default async function resetUserPassword(req: Request, res: Response): Promise<void> {
  const admin = (req as AuthedRequest).user;
  const id = z.string().uuid().parse(req.params.userId);
  if (id === admin.id)
    throw ApiError.badRequest('Change your own password on the My account page.');
  const password = temporaryPassword();
  const rows = await query<{ id: string; email: string }>(
    `UPDATE users SET password_hash = $2, must_change_password = true, updated_at = now()
     WHERE id = $1 RETURNING id, email`,
    [id, await bcrypt.hash(password, 12)],
  );
  if (!rows.length) throw ApiError.notFound('User');
  await revokeSessions(id);
  await audit('user.password_reset', {
    userId: admin.id,
    ip: req.ip,
    detail: { targetUserId: id, email: rows[0].email },
  });
  res.json({ temporaryPassword: password });
}
