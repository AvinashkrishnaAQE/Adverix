import type { Request, Response } from 'express';

import { listUsersWithProjects } from '../../queries/users.queries.js';

/** Everyone in the workspace with the projects they're on and their role in each (admins only). */
export default async function getUsers(_req: Request, res: Response): Promise<void> {
  const rows = await listUsersWithProjects();
  res.json({
    users: rows.map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      role: u.role,
      isActive: u.is_active,
      mustChangePassword: u.must_change_password,
      invitePending: u.invite_pending,
      lastLoginAt: u.last_login_at,
      createdAt: u.created_at,
      projects: u.projects,
    })),
  });
}
