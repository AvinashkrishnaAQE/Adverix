import type { Request, Response } from 'express';

import { endSession, type AuthedRequest } from '../../api/middleware/auth.js';
import { audit } from '../../services/audit/audit.service.js';
import { revokeSession } from '../../queries/sessions.queries.js';

export default async function logout(req: Request, res: Response): Promise<void> {
  const user = (req as AuthedRequest).user;
  await revokeSession(user.sessionId);
  await audit('auth.logout', { userId: user.id, ip: req.ip });
  endSession(res);
  res.json({ ok: true });
}
