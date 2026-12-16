import type { Request, Response } from 'express';

import { hashResetToken } from '../../services/users/password-reset.service.js';
import { queryOne } from '../../shared/config/database.js';
import { checkResetSchema } from '../../validators/accounts.validators.js';

/**
 * Public. Tells the reset and set-password pages whether their link still works, and whether it is
 * an invite, before the person types anything.
 */
export default async function checkResetLink(req: Request, res: Response): Promise<void> {
  const parsed = checkResetSchema.safeParse(req.body);
  if (!parsed.success) {
    res.json({ valid: false });
    return;
  }
  const row = await queryOne<{ purpose: 'reset' | 'invite' }>(
    `SELECT r.purpose FROM password_resets r JOIN users u ON u.id = r.user_id
     WHERE r.token_hash = $1 AND r.used_at IS NULL AND r.expires_at > now() AND u.is_active`,
    [hashResetToken(parsed.data.token)],
  );
  res.json(row ? { valid: true, purpose: row.purpose } : { valid: false });
}
