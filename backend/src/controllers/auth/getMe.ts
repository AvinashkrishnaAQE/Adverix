import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';

export default async function getMe(req: Request, res: Response): Promise<void> {
  res.json({ user: (req as AuthedRequest).user });
}
