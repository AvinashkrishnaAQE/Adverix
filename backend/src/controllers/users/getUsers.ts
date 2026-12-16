import type { Request, Response } from 'express';

import { query } from '../../shared/config/database.js';

/** Everyone in the workspace with the projects they're on and their role in each (admins only). */
export default async function getUsers(_req: Request, res: Response): Promise<void> {
  const rows = await query<{
    id: string;
    email: string;
    name: string;
    role: string;
    is_active: boolean;
    must_change_password: boolean;
    invite_pending: boolean;
    last_login_at: string | null;
    created_at: string;
    projects: { id: string; name: string; role: string }[];
  }>(
    `SELECT u.id, u.email, u.name, u.role, u.is_active, u.must_change_password, u.invite_pending,
       u.last_login_at, u.created_at,
       COALESCE(
         (SELECT json_agg(json_build_object('id', p.id, 'name', p.name, 'role', m.role)
                          ORDER BY lower(p.name))
          FROM project_members m JOIN projects p ON p.id = m.project_id
          WHERE m.user_id = u.id AND p.archived_at IS NULL),
         '[]'::json) AS projects
     FROM users u ORDER BY u.is_active DESC, u.role, lower(u.name)`,
  );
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
