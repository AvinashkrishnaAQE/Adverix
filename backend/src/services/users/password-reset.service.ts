import crypto from 'node:crypto';

/** How long a reset link works, and how many may be asked for per account per hour. */
export const RESET_LINK_MINUTES = 30;
export const RESET_LINKS_PER_HOUR = 3;

export function newResetToken(): { token: string; hash: string } {
  const token = crypto.randomBytes(32).toString('base64url');
  return { token, hash: hashResetToken(token) };
}

/** Only this hash is stored; the token itself lives in the email. */
export function hashResetToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}
