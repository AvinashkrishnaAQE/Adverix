import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { audit } from '../../services/audit/audit.service.js';
import { emailEnabled, sendAddedToProject } from '../../services/email/email.service.js';
import { listMembers, memberRole, publicMember } from '../../services/projects/members.service.js';
import { assertRedTeamAdmin, loadProject } from '../../services/projects/project.service.js';
import {
  addToProject,
  createInvitedUser,
  sendInviteLink,
  type InviteResult,
} from '../../services/users/users.service.js';
import { queryOne } from '../../shared/config/database.js';
import { env } from '../../shared/config/env.js';
import { addMemberSchema } from '../../validators/accounts.validators.js';

const ROLE_LABEL = {
  red_team_admin: 'Red team admin',
  red_team_tester: 'Red team tester',
  red_team_viewer: 'Red team viewer',
} as const;

/**
 * Adds someone to the project (Red team admins only). Someone already in Adverix is added and told
 * by email; a new email address becomes a new account with an invite that names this project.
 */
export default async function addMember(req: Request, res: Response): Promise<void> {
  const admin = (req as AuthedRequest).user;
  const p = await loadProject(req.params.projectId, admin.id);
  assertRedTeamAdmin(p);
  if (p.archived_at) throw ApiError.conflict('Restore the project before changing its people.');
  const body = addMemberSchema.parse(req.body);

  let person = await queryOne<{ id: string; name: string; email: string; is_active: boolean }>(
    'SELECT id, name, email, is_active FROM users WHERE email = $1',
    [body.email],
  );
  let invite: InviteResult | null = null;
  if (person) {
    if (!person.is_active)
      throw ApiError.conflict(
        `${person.name}'s access to Adverix is blocked. A workspace admin must allow it first.`,
      );
    const current = await memberRole(p.id, person.id);
    if (current)
      throw ApiError.conflict(
        `${person.name} is already on this project as ${ROLE_LABEL[current]}.`,
      );
    await addToProject(p.id, person.id, body.role, admin.id);
    if (emailEnabled())
      void sendAddedToProject(
        person.email,
        person.name,
        admin.name,
        { name: p.name, role: body.role },
        `${env().FRONTEND_URL.replace(/\/$/, '')}/p/${p.id}/home`,
      );
  } else {
    if (!body.name)
      throw ApiError.badRequest('This person is new to Adverix. Enter their name too.', [
        { path: 'name', message: 'Enter their name. They are new to Adverix.' },
      ]);
    const created = await createInvitedUser({ email: body.email, name: body.name, role: 'member' });
    person = { id: created.id, name: body.name, email: body.email, is_active: true };
    await addToProject(p.id, person.id, body.role, admin.id);
    invite = await sendInviteLink(person, admin.name, req.ip);
    await audit('user.created', {
      userId: admin.id,
      projectId: p.id,
      ip: req.ip,
      detail: {
        targetUserId: person.id,
        email: person.email,
        role: 'member',
        emailed: invite.emailed,
      },
    });
  }

  await audit('project.member_added', {
    userId: admin.id,
    projectId: p.id,
    ip: req.ip,
    detail: {
      targetUserId: person.id,
      email: person.email,
      role: body.role,
      newUser: Boolean(invite),
    },
  });
  const member = (await listMembers(p.id)).find((m) => m.user_id === person!.id)!;
  res.status(201).json({ member: publicMember(member), invite });
}
