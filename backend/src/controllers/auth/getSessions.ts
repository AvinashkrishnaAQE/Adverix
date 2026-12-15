import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { query } from '../../shared/config/database.js';

/** The signed-in user's devices: every sign-in that is not signed out or expired. */
export default async function getSessions(req: Request, res: Response): Promise<void> {
  const user = (req as AuthedRequest).user;
  const rows = await query<{
    id: string;
    created_at: string;
    last_seen_at: string;
    ip: string | null;
    user_agent: string | null;
  }>(
    `SELECT id, created_at, last_seen_at, ip, user_agent FROM sessions
     WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now()
     ORDER BY last_seen_at DESC`,
    [user.id],
  );
  res.json({
    sessions: rows.map((r) => ({
      id: r.id,
      createdAt: r.created_at,
      lastSeenAt: r.last_seen_at,
      ip: r.ip,
      userAgent: r.user_agent,
      current: r.id === user.sessionId,
    })),
  });
}
