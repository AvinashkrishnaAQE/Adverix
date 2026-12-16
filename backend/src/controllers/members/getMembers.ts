import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { listMembers, publicMember } from '../../services/projects/members.service.js';
import { loadProject } from '../../services/projects/project.service.js';
import { query } from '../../shared/config/database.js';

/**
 * The project's People: everyone on it with their role, plus the workspace admins who can open it
 * without being added. Anyone on the project may look; only Project admins may change it.
 */
export default async function getMembers(req: Request, res: Response): Promise<void> {
  const user = (req as AuthedRequest).user;
  const p = await loadProject(req.params.projectId, user.id);
  const members = await listMembers(p.id);
  const onProject = new Set(members.map((m) => m.user_id));
  const admins = await query<{ id: string; name: string; email: string }>(
    "SELECT id, name, email FROM users WHERE role = 'admin' AND is_active ORDER BY lower(name)",
  );
  res.json({
    members: members.map(publicMember),
    workspaceAdmins: admins.filter((a) => !onProject.has(a.id)),
    you: { role: p.member_role, viaWorkspace: Boolean(p.via_workspace) },
    canManage: p.member_role === 'admin' && !p.archived_at,
  });
}
