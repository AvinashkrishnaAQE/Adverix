import bcrypt from 'bcryptjs';
import type { Request, Response } from 'express';

import { ApiError } from '../../api/middleware/error-handler.js';
import { audit } from '../../services/audit/audit.service.js';
import { hashResetToken } from '../../services/users/password-reset.service.js';
import { revokeSessions } from '../../services/users/users.service.js';
import { withTransaction } from '../../shared/config/database.js';
import { resetPasswordSchema } from '../../validators/accounts.validators.js';

/**
 * Public. Sets a new password from an emailed link. The link is used up, and the person is signed
 * out on every device; they then sign in with the new password.
 */
export default async function resetPassword(req: Request, res: Response): Promise<void> {
  const { token, newPassword } = resetPasswordSchema.parse(req.body);
  const hash = await bcrypt.hash(newPassword, 12);

  const userId = await withTransaction(async (db) => {
    const r = await db.query<{ id: string; user_id: string }>(
      `SELECT r.id, r.user_id FROM password_resets r JOIN users u ON u.id = r.user_id
       WHERE r.token_hash = $1 AND r.used_at IS NULL AND r.expires_at > now() AND u.is_active
       FOR UPDATE OF r`,
      [hashResetToken(token)],
    );
    const link = r.rows[0];
    if (!link) return null;
    await db.query(
      `UPDATE users SET password_hash = $2, must_change_password = false,
         password_changed_at = now(), updated_at = now() WHERE id = $1`,
      [link.user_id, hash],
    );
    await db.query(
      'UPDATE password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL',
      [link.user_id],
    );
    return link.user_id;
  });
  if (!userId)
    throw new ApiError(
      400,
      'RESET_LINK_INVALID',
      'This link has expired or was already used. Ask for a new one.',
    );

  const signedOut = await revokeSessions(userId);
  await audit('auth.password_reset', { userId, ip: req.ip, detail: { signedOut } });
  res.json({ ok: true });
}
