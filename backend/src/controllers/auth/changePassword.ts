import bcrypt from 'bcryptjs';
import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { audit } from '../../services/audit/audit.service.js';
import { revokeSessions } from '../../services/users/users.service.js';
import { findPasswordHash, setPassword } from '../../queries/users.queries.js';
import { changePasswordSchema } from '../../validators/accounts.validators.js';

/** Changes the signed-in user's own password. Every other device is signed out; this one stays. */
export default async function changePassword(req: Request, res: Response): Promise<void> {
  const user = (req as AuthedRequest).user;
  const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);
  const passwordHash = await findPasswordHash(user.id);
  if (!passwordHash || !(await bcrypt.compare(currentPassword, passwordHash))) {
    await audit('auth.password_change_failed', { userId: user.id, ip: req.ip });
    throw new ApiError(400, 'WRONG_PASSWORD', 'Your current password is not right.');
  }
  const hash = await bcrypt.hash(newPassword, 12);
  await setPassword(user.id, hash);
  const signedOut = await revokeSessions(user.id, user.sessionId);
  await audit('auth.password_changed', { userId: user.id, ip: req.ip, detail: { signedOut } });
  res.json({ ok: true, signedOut });
}
