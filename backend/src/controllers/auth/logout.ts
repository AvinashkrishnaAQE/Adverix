import type { Request, Response } from 'express';

import { endSession, type AuthedRequest } from '../../api/middleware/auth.js';
import { audit } from '../../services/audit/audit.service.js';

export default async function logout(req: Request, res: Response): Promise<void> {
  await audit('auth.logout', { userId: (req as AuthedRequest).user.id, ip: req.ip });
  endSession(res);
  res.json({ ok: true });
}
