import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { listMembers, publicMember } from '../../services/projects/members.service.js';
import { loadProject } from '../../services/projects/project.service.js';

/** The project's People: everyone on it with their role. Anyone on the project may look; only
 * Red team admins may change it. */
export default async function getMembers(req: Request, res: Response): Promise<void> {
  const user = (req as AuthedRequest).user;
  const p = await loadProject(req.params.projectId, user.id);
  const members = await listMembers(p.id);
  res.json({
    members: members.map(publicMember),
    you: { role: p.member_role },
    canManage: p.member_role === 'red_team_admin' && !p.archived_at,
  });
}
