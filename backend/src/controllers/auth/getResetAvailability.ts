import type { Request, Response } from 'express';

import { emailEnabled } from '../../services/email/email.service.js';

/** Public: whether the sign-in page should offer "Forgot password?" (only once SMTP is set up). */
export default async function getResetAvailability(_req: Request, res: Response): Promise<void> {
  res.json({ enabled: emailEnabled() });
}
