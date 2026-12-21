import type { Request, Response } from 'express';
import { z } from 'zod';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { audit } from '../../services/audit/audit.service.js';
import { memberRole, otherRedTeamAdmins } from '../../services/projects/members.service.js';
import { assertRedTeamAdmin, loadProject } from '../../services/projects/project.service.js';
import { addToProject } from '../../services/users/users.service.js';
import { queryOne } from '../../shared/config/database.js';
import { updateMemberSchema } from '../../validators/accounts.validators.js';

/**
 * Changes someone's role on the project (Red team admins only). Nobody changes their own role, and
 * the project always keeps at least one Red team admin of its own.
 */
export default async function updateMember(req: Request, res: Response): Promise<void> {
  const admin = (req as AuthedRequest).user;
  const p = await loadProject(req.params.projectId, admin.id);
  assertRedTeamAdmin(p);
  if (p.archived_at) throw ApiError.conflict('Restore the project before changing its people.');
  const userId = z.string().uuid().parse(req.params.userId);
  const { role } = updateMemberSchema.parse(req.body);
  if (userId === admin.id)
    throw ApiError.badRequest("You can't change your own role. Ask another Red team admin.");

  const current = await memberRole(p.id, userId);
  if (!current) throw ApiError.notFound('Person on this project');
  if (current === role) {
    res.json({ ok: true });
    return;
  }
  if (current === 'red_team_admin' && !(await otherRedTeamAdmins(p.id, userId)))
    throw ApiError.badRequest(
      'A project needs at least one Red team admin. Make someone else Red team admin first.',
    );

  const addedBy = await queryOne<{ added_by: string | null }>(
    'SELECT added_by FROM project_members WHERE project_id = $1 AND user_id = $2',
    [p.id, userId],
  );
  await addToProject(p.id, userId, role, addedBy?.added_by ?? admin.id);
  const target = await queryOne<{ email: string }>('SELECT email FROM users WHERE id = $1', [
    userId,
  ]);
  await audit('project.member_role_changed', {
    userId: admin.id,
    projectId: p.id,
    ip: req.ip,
    detail: { targetUserId: userId, email: target?.email, from: current, role },
  });
  res.json({ ok: true });
}
