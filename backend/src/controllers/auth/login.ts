import bcrypt from 'bcryptjs';
import type { Request, Response } from 'express';

import { ApiError } from '../../api/middleware/error-handler.js';
import { startSession } from '../../api/middleware/auth.js';
import { audit } from '../../services/audit/audit.service.js';
import { findUserForLogin, markLogin } from '../../queries/users.queries.js';
import { loginSchema } from '../../validators/auth.validators.js';

// A real bcrypt hash of a random string: unknown emails take as long as wrong passwords.
const DUMMY_HASH = bcrypt.hashSync('provvex-timing-equaliser', 12);

export default async function login(req: Request, res: Response): Promise<void> {
  const { email, password } = loginSchema.parse(req.body);
  const user = await findUserForLogin(email);
  const ok = await bcrypt.compare(password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !ok || !user.is_active) {
    await audit('auth.login_failed', { userId: user?.id ?? null, ip: req.ip, detail: { email } });
    // One message for unknown email, wrong password and disabled user.
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
  }
  await markLogin(user.id);
  await startSession(req, res, user.id);
  await audit('auth.login', { userId: user.id, ip: req.ip });
  res.json({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      mustChangePassword: user.must_change_password,
    },
  });
}
