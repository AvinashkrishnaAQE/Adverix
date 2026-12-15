import type { Request, Response } from 'express';

import { endSession, type AuthedRequest } from '../../api/middleware/auth.js';
import { audit } from '../../services/audit/audit.service.js';
import { query } from '../../shared/config/database.js';

export default async function logout(req: Request, res: Response): Promise<void> {
  const user = (req as AuthedRequest).user;
  await query('UPDATE sessions SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL', [
    user.sessionId,
  ]);
  await audit('auth.logout', { userId: user.id, ip: req.ip });
  endSession(res);
  res.json({ ok: true });
}
