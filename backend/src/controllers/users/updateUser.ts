import type { Request, Response } from 'express';
import { z } from 'zod';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { audit } from '../../services/audit/audit.service.js';
import { joinAllProjects, revokeSessions, type Role } from '../../services/users/users.service.js';
import { query, queryOne } from '../../shared/config/database.js';
import { updateUserSchema } from '../../validators/accounts.validators.js';

/**
 * Renames a user, changes their role, or blocks or allows their access (admins only). An admin
 * cannot change their own role or block themselves, and the last active admin always stays.
 * Blocking access signs the person out everywhere.
 */
export default async function updateUser(req: Request, res: Response): Promise<void> {
  const admin = (req as AuthedRequest).user;
  const id = z.string().uuid().parse(req.params.userId);
  const body = updateUserSchema.parse(req.body);
  const user = await queryOne<{ id: string; email: string; role: Role; is_active: boolean }>(
    'SELECT id, email, role, is_active FROM users WHERE id = $1',
    [id],
  );
  if (!user) throw ApiError.notFound('User');
  const self = id === admin.id;
  if (self && body.role && body.role !== user.role)
    throw ApiError.badRequest('You cannot change your own role. Ask another admin.');
  if (self && body.isActive === false)
    throw ApiError.badRequest('You cannot block your own access.');

  const losesAdmin =
    user.role === 'admin' &&
    user.is_active &&
    ((body.role && body.role !== 'admin') || body.isActive === false);
  if (losesAdmin) {
    const others = await queryOne<{ n: number }>(
      "SELECT count(*)::int AS n FROM users WHERE role = 'admin' AND is_active AND id <> $1",
      [id],
    );
    if (!others?.n) throw ApiError.badRequest('There must always be at least one active admin.');
  }

  await query(
    `UPDATE users SET name = COALESCE($2, name), role = COALESCE($3, role),
       is_active = COALESCE($4, is_active), updated_at = now() WHERE id = $1`,
    [id, body.name ?? null, body.role ?? null, body.isActive ?? null],
  );
  if (body.role && body.role !== user.role) await joinAllProjects(id, body.role);
  if (body.isActive === false) await revokeSessions(id);
  await audit('user.updated', {
    userId: admin.id,
    ip: req.ip,
    detail: { targetUserId: id, email: user.email, ...body },
  });
  res.json({ ok: true });
}
