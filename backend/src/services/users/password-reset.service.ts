import crypto from 'node:crypto';

import { query } from '../../shared/config/database.js';
import { env } from '../../shared/config/env.js';

/** How long a reset link works, and how many may be asked for per account per hour. */
export const RESET_LINK_MINUTES = 30;
export const RESET_LINKS_PER_HOUR = 3;
/** How long an invite ("set your password") link works. */
export const INVITE_LINK_DAYS = 7;

export type LinkPurpose = 'reset' | 'invite';

export function newResetToken(): { token: string; hash: string } {
  const token = crypto.randomBytes(32).toString('base64url');
  return { token, hash: hashResetToken(token) };
}

/** Only this hash is stored; the token itself lives in the email. */
export function hashResetToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/**
 * Makes a new one-use link for setting a password and returns its full URL. Older unused links
 * for the same person stop working, so only the newest one does.
 */
export async function issuePasswordLink(
  userId: string,
  purpose: LinkPurpose,
  ip: string | undefined,
): Promise<string> {
  const { token, hash } = newResetToken();
  const minutes = purpose === 'invite' ? INVITE_LINK_DAYS * 24 * 60 : RESET_LINK_MINUTES;
  await query('UPDATE password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [
    userId,
  ]);
  await query(
    `INSERT INTO password_resets (user_id, token_hash, expires_at, ip, purpose)
     VALUES ($1, $2, now() + make_interval(mins => $3), $4, $5)`,
    [userId, hash, minutes, ip ?? null, purpose],
  );
  const page = purpose === 'invite' ? 'set-password' : 'reset-password';
  return `${env().FRONTEND_URL.replace(/\/$/, '')}/${page}?token=${token}`;
}
