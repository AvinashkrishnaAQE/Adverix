import bcrypt from 'bcryptjs';
import type { Request, Response } from 'express';

import { ApiError } from '../../api/middleware/error-handler.js';
import { audit } from '../../services/audit/audit.service.js';
import { hashResetToken } from '../../services/users/password-reset.service.js';
import { revokeSessions } from '../../services/users/users.service.js';
import { lockValidLink, useUpLinks } from '../../queries/password-resets.queries.js';
import { setPassword } from '../../queries/users.queries.js';
import { withTransaction } from '../../shared/config/database.js';
import { resetPasswordSchema } from '../../validators/accounts.validators.js';

/**
 * Public. Sets a password from an emailed link: a reset link, or the invite a new user gets. The
 * link is used up, and the person is signed out on every device; they then sign in with it.
 */
export default async function resetPassword(req: Request, res: Response): Promise<void> {
  const { token, newPassword } = resetPasswordSchema.parse(req.body);
  const hash = await bcrypt.hash(newPassword, 12);

  const done = await withTransaction(async (db) => {
    const link = await lockValidLink(hashResetToken(token), db);
    if (!link) return null;
    await setPassword(link.user_id, hash, db);
    await useUpLinks(link.user_id, db);
    return { userId: link.user_id, purpose: link.purpose };
  });
  if (!done)
    throw new ApiError(
      400,
      'RESET_LINK_INVALID',
      'This link has expired or was already used. Ask for a new one.',
    );

  const signedOut = await revokeSessions(done.userId);
  await audit(done.purpose === 'invite' ? 'auth.invite_accepted' : 'auth.password_reset', {
    userId: done.userId,
    ip: req.ip,
    detail: { signedOut },
  });
  res.json({ ok: true });
}
