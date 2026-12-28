import type { Request, Response } from 'express';
import { z } from 'zod';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { audit } from '../../services/audit/audit.service.js';
import { revokeSessions } from '../../services/users/users.service.js';
import {
  countOtherActiveAdmins,
  findUserForUpdate,
  updateUserFields,
} from '../../queries/users.queries.js';
import { updateUserSchema } from '../../validators/accounts.validators.js';

/**
 * Renames a user, changes their workspace role (Admin or Member), or blocks or allows their access (admins only). An admin
 * cannot change their own role or block themselves, and the last active admin always stays.
 * Blocking access signs the person out everywhere.
 */
export default async function updateUser(req: Request, res: Response): Promise<void> {
  const admin = (req as AuthedRequest).user;
  const id = z.string().uuid().parse(req.params.userId);
  const body = updateUserSchema.parse(req.body);
  const user = await findUserForUpdate(id);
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
    if (!(await countOtherActiveAdmins(id)))
      throw ApiError.badRequest('There must always be at least one active admin.');
  }

  await updateUserFields(id, {
    name: body.name ?? null,
    role: body.role ?? null,
    isActive: body.isActive ?? null,
  });
  if (body.isActive === false) await revokeSessions(id);
  await audit('user.updated', {
    userId: admin.id,
    ip: req.ip,
    detail: { targetUserId: id, email: user.email, ...body },
  });
  res.json({ ok: true });
}
