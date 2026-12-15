import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { audit } from '../../services/audit/audit.service.js';
import { revokeSessions } from '../../services/users/users.service.js';

/** Signs the user out of every device but this one. */
export default async function revokeOtherSessions(req: Request, res: Response): Promise<void> {
  const user = (req as AuthedRequest).user;
  const signedOut = await revokeSessions(user.id, user.sessionId);
  await audit('auth.sessions_revoked', { userId: user.id, ip: req.ip, detail: { signedOut } });
  res.json({ ok: true, signedOut });
}
