import type { Request, Response } from 'express';

import { hashResetToken } from '../../services/users/password-reset.service.js';
import { findValidLinkPurpose } from '../../queries/password-resets.queries.js';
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
  const purpose = await findValidLinkPurpose(hashResetToken(parsed.data.token));
  res.json(purpose ? { valid: true, purpose } : { valid: false });
}
