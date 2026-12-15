import bcrypt from 'bcryptjs';
import type { Request, Response } from 'express';

import { ApiError } from '../../api/middleware/error-handler.js';
import { startSession } from '../../api/middleware/auth.js';
import { audit } from '../../services/audit/audit.service.js';
import { query, queryOne } from '../../shared/config/database.js';
import { loginSchema } from '../../validators/auth.validators.js';

// A real bcrypt hash of a random string: unknown emails take as long as wrong passwords.
const DUMMY_HASH = bcrypt.hashSync('adverix-timing-equaliser', 12);

type UserRow = {
  id: string;
  email: string;
  name: string;
  role: string;
  password_hash: string;
  is_active: boolean;
  must_change_password: boolean;
};

export default async function login(req: Request, res: Response): Promise<void> {
  const { email, password } = loginSchema.parse(req.body);
  const user = await queryOne<UserRow>(
    'SELECT id, email, name, role, password_hash, is_active, must_change_password FROM users WHERE email = $1',
    [email],
  );
  const ok = await bcrypt.compare(password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !ok || !user.is_active) {
    await audit('auth.login_failed', { userId: user?.id ?? null, ip: req.ip, detail: { email } });
    // One message for unknown email, wrong password and disabled user.
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
  }
  await query('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id]);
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
