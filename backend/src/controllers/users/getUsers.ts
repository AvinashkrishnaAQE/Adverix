import type { Request, Response } from 'express';

import { query } from '../../shared/config/database.js';

/** Everyone in the workspace (admins only). */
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
  }>(
    `SELECT id, email, name, role, is_active, must_change_password, invite_pending, last_login_at,
       created_at
     FROM users ORDER BY is_active DESC, role, name`,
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
    })),
  });
}
