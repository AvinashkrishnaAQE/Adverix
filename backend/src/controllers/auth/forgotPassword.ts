import type { Request, Response } from 'express';

import { ApiError } from '../../api/middleware/error-handler.js';
import { audit } from '../../services/audit/audit.service.js';
import { emailEnabled, sendPasswordReset } from '../../services/email/email.service.js';
import {
  newResetToken,
  RESET_LINK_MINUTES,
  RESET_LINKS_PER_HOUR,
} from '../../services/users/password-reset.service.js';
import { query, queryOne } from '../../shared/config/database.js';
import { env } from '../../shared/config/env.js';
import { forgotPasswordSchema } from '../../validators/accounts.validators.js';

/**
 * Public. Emails a one-use reset link that works for 30 minutes. The answer is the same whether or
 * not the email has an account, so the page can't be used to find out who has one. Blocked
 * accounts and unknown emails get no email; more than 3 requests an hour per account are ignored.
 * A new link cancels any older unused ones.
 */
export default async function forgotPassword(req: Request, res: Response): Promise<void> {
  if (!emailEnabled())
    throw new ApiError(503, 'EMAIL_OFF', 'Password reset by email is not set up.');
  const { email } = forgotPasswordSchema.parse(req.body);
  const answer = { ok: true };

  const user = await queryOne<{ id: string; name: string; email: string; is_active: boolean }>(
    'SELECT id, name, email, is_active FROM users WHERE lower(email) = $1',
    [email],
  );
  if (!user || !user.is_active) {
    res.json(answer);
    return;
  }

  const recent = await queryOne<{ n: number }>(
    `SELECT count(*)::int AS n FROM password_resets
     WHERE user_id = $1 AND created_at > now() - interval '1 hour'`,
    [user.id],
  );
  if ((recent?.n ?? 0) >= RESET_LINKS_PER_HOUR) {
    await audit('auth.password_reset_limited', { userId: user.id, ip: req.ip });
    res.json(answer);
    return;
  }

  const { token, hash } = newResetToken();
  // Cancel older unused links so only the newest one works.
  await query('UPDATE password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [
    user.id,
  ]);
  await query(
    `INSERT INTO password_resets (user_id, token_hash, expires_at, ip)
     VALUES ($1, $2, now() + make_interval(mins => $3), $4)`,
    [user.id, hash, RESET_LINK_MINUTES, req.ip ?? null],
  );
  await audit('auth.password_reset_requested', { userId: user.id, ip: req.ip });

  const link = `${env().FRONTEND_URL.replace(/\/$/, '')}/reset-password?token=${token}`;
  // Not awaited: a known email must not answer slower than an unknown one.
  void sendPasswordReset(user.email, user.name, link, RESET_LINK_MINUTES);
  res.json(answer);
}
