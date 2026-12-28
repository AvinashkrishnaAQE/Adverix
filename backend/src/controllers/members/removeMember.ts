import type { Request, Response } from 'express';
import { z } from 'zod';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { audit } from '../../services/audit/audit.service.js';
import { memberRole, otherRedTeamAdmins } from '../../services/projects/members.service.js';
import { assertRedTeamAdmin, loadProject } from '../../services/projects/project.service.js';
import { deleteProjectMember } from '../../queries/project-members.queries.js';
import { findUserEmail } from '../../queries/users.queries.js';

/**
 * Takes someone off the project. Red team admins can remove anyone; anyone can leave a project
 * themselves. The project always keeps at least one Red team admin of its own. Their past work
 * (tests, findings, labels) stays, with their name on it.
 */
export default async function removeMember(req: Request, res: Response): Promise<void> {
  const user = (req as AuthedRequest).user;
  const p = await loadProject(req.params.projectId, user.id);
  const userId = z.string().uuid().parse(req.params.userId);
  const self = userId === user.id;
  if (!self) assertRedTeamAdmin(p);
  if (p.archived_at) throw ApiError.conflict('Restore the project before changing its people.');

  const current = await memberRole(p.id, userId);
  if (!current) throw ApiError.notFound('Person on this project');
  if (current === 'red_team_admin' && !(await otherRedTeamAdmins(p.id, userId)))
    throw ApiError.badRequest(
      'A project needs at least one Red team admin. Make someone else Red team admin first.',
    );

  await deleteProjectMember(p.id, userId);
  const email = await findUserEmail(userId);
  await audit(self ? 'project.member_left' : 'project.member_removed', {
    userId: user.id,
    projectId: p.id,
    ip: req.ip,
    detail: { targetUserId: userId, email: email ?? undefined, role: current },
  });
  res.json({ ok: true });
}
