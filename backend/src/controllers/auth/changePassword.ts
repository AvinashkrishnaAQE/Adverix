import bcrypt from 'bcryptjs';
import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { audit } from '../../services/audit/audit.service.js';
import { revokeSessions } from '../../services/users/users.service.js';
import { query, queryOne } from '../../shared/config/database.js';
import { changePasswordSchema } from '../../validators/accounts.validators.js';

/** Changes the signed-in user's own password. Every other device is signed out; this one stays. */
export default async function changePassword(req: Request, res: Response): Promise<void> {
  const user = (req as AuthedRequest).user;
  const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);
  const row = await queryOne<{ password_hash: string }>(
    'SELECT password_hash FROM users WHERE id = $1',
    [user.id],
  );
  if (!row || !(await bcrypt.compare(currentPassword, row.password_hash))) {
    await audit('auth.password_change_failed', { userId: user.id, ip: req.ip });
    throw new ApiError(400, 'WRONG_PASSWORD', 'Your current password is not right.');
  }
  const hash = await bcrypt.hash(newPassword, 12);
  await query(
    `UPDATE users SET password_hash = $2, must_change_password = false, invite_pending = false,
       password_changed_at = now(), updated_at = now() WHERE id = $1`,
    [user.id, hash],
  );
  const signedOut = await revokeSessions(user.id, user.sessionId);
  await audit('auth.password_changed', { userId: user.id, ip: req.ip, detail: { signedOut } });
  res.json({ ok: true, signedOut });
}
