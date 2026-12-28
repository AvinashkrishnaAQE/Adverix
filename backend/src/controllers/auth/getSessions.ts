import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { listActiveSessions } from '../../queries/sessions.queries.js';

/** The signed-in user's devices: every sign-in that is not signed out or expired. */
export default async function getSessions(req: Request, res: Response): Promise<void> {
  const user = (req as AuthedRequest).user;
  const rows = await listActiveSessions(user.id);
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
