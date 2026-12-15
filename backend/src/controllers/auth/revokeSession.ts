import type { Request, Response } from 'express';
import { z } from 'zod';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { audit } from '../../services/audit/audit.service.js';
import { query } from '../../shared/config/database.js';

/** Signs one of the user's other devices out. This device signs out with "Sign out" instead. */
export default async function revokeSession(req: Request, res: Response): Promise<void> {
  const user = (req as AuthedRequest).user;
  const id = z.string().uuid().parse(req.params.sessionId);
  if (id === user.sessionId)
    throw ApiError.badRequest('Use "Sign out" to sign out of this device.');
  const rows = await query(
    `UPDATE sessions SET revoked_at = now()
     WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL RETURNING id`,
    [id, user.id],
  );
  if (!rows.length) throw new ApiError(404, 'NOT_FOUND', 'That device is already signed out.');
  await audit('auth.session_revoked', { userId: user.id, ip: req.ip, detail: { sessionId: id } });
  res.json({ ok: true });
}
