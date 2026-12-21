import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { query, queryOne } from '../../shared/config/database.js';

/**
 * Workspace monitoring (workspace admins only): how many projects and people there are, and for
 * each project its members by role, its Red team admins and two dates. Numbers and names only:
 * nothing from inside a project (setup, tests, findings) is ever returned here.
 */
export default async function getWorkspaceOverview(req: Request, res: Response): Promise<void> {
  const me = (req as AuthedRequest).user;
  const people = await queryOne<{
    total: number;
    active: number;
    invited: number;
    blocked: number;
  }>(
    `SELECT count(*)::int AS total,
       count(*) FILTER (WHERE is_active AND NOT invite_pending)::int AS active,
       count(*) FILTER (WHERE is_active AND invite_pending)::int AS invited,
       count(*) FILTER (WHERE NOT is_active)::int AS blocked
     FROM users`,
  );
  const projects = await query<{
    id: string;
    name: string;
    environment: string;
    archived_at: string | null;
    created_at: string;
    created_by_name: string | null;
    last_test_at: string | null;
    admins: number;
    testers: number;
    viewers: number;
    admin_names: string[];
    you_are_member: boolean;
    tests_30d: number;
    tests_total: number;
    weekly: number[];
  }>(
    `SELECT p.id, p.name, p.environment, p.archived_at, p.created_at, c.name AS created_by_name,
       (SELECT max(created_at) FROM campaigns k WHERE k.project_id = p.id) AS last_test_at,
       count(m.user_id) FILTER (WHERE m.role = 'red_team_admin')::int AS admins,
       count(m.user_id) FILTER (WHERE m.role = 'red_team_tester')::int AS testers,
       count(m.user_id) FILTER (WHERE m.role = 'red_team_viewer')::int AS viewers,
       COALESCE(array_agg(u.name ORDER BY lower(u.name)) FILTER (WHERE m.role = 'red_team_admin'), '{}')
         AS admin_names,
       bool_or(m.user_id = $1) IS TRUE AS you_are_member,
       (SELECT count(*)::int FROM campaigns k
         WHERE k.project_id = p.id AND k.created_at >= now() - interval '30 days') AS tests_30d,
       (SELECT count(*)::int FROM campaigns k WHERE k.project_id = p.id) AS tests_total,
       (SELECT array_agg(n ORDER BY week) FROM (
          SELECT w.week, (SELECT count(*)::int FROM campaigns k WHERE k.project_id = p.id
                           AND k.created_at >= w.week AND k.created_at < w.week + interval '1 week') AS n
          FROM generate_series(date_trunc('week', now()) - interval '7 weeks', date_trunc('week', now()),
                               interval '1 week') AS w(week)) x) AS weekly
     FROM projects p
     LEFT JOIN users c ON c.id = p.created_by
     LEFT JOIN project_members m ON m.project_id = p.id
     LEFT JOIN users u ON u.id = m.user_id
     GROUP BY p.id, c.name
     ORDER BY p.archived_at IS NOT NULL, lower(p.name)`,
    [me.id],
  );
  // Everyone, for the people breakdown, waiting invites and recent sign-ins. Names and dates only.
  const users = await query<{
    id: string;
    name: string;
    role: 'admin' | 'red_team_admin' | 'member';
    is_active: boolean;
    invite_pending: boolean;
    last_login_at: string | null;
    invited_at: string;
    projects: number;
  }>(
    `SELECT u.id, u.name, u.role, u.is_active, u.invite_pending, u.last_login_at,
       COALESCE((SELECT max(r.created_at) FROM password_resets r
                 WHERE r.user_id = u.id AND r.purpose = 'invite'), u.created_at) AS invited_at,
       (SELECT count(*)::int FROM project_members m JOIN projects p ON p.id = m.project_id
        WHERE m.user_id = u.id AND p.archived_at IS NULL) AS projects
     FROM users u ORDER BY lower(u.name)`,
  );
  const allowed = users.filter((u) => u.is_active);
  // How many tests started each week over the last 12 weeks: counts only, no results.
  const weeks = await query<{ week: string; tests: number; projects: number }>(
    `SELECT w.week, count(c.id)::int AS tests, count(DISTINCT c.project_id)::int AS projects
     FROM generate_series(date_trunc('week', now()) - interval '11 weeks', date_trunc('week', now()),
                          interval '1 week') AS w(week)
     LEFT JOIN campaigns c ON c.created_at >= w.week AND c.created_at < w.week + interval '1 week'
     GROUP BY w.week ORDER BY w.week`,
  );
  res.json({
    people: {
      ...people,
      byRole: {
        admin: allowed.filter((u) => u.role === 'admin').length,
        red_team_admin: allowed.filter((u) => u.role === 'red_team_admin').length,
        member: allowed.filter((u) => u.role === 'member').length,
      },
      waiting: allowed
        .filter((u) => u.invite_pending)
        .map((u) => ({ id: u.id, name: u.name, role: u.role, invitedAt: u.invited_at })),
      idleRedTeamAdmins: allowed
        .filter((u) => u.role === 'red_team_admin' && !u.invite_pending && u.projects === 0)
        .map((u) => ({ id: u.id, name: u.name })),
      recentSignIns: allowed
        .filter((u) => u.last_login_at)
        .sort((a, b) => new Date(b.last_login_at!).getTime() - new Date(a.last_login_at!).getTime())
        .slice(0, 5)
        .map((u) => ({ id: u.id, name: u.name, role: u.role, lastLoginAt: u.last_login_at })),
    },
    activity: { weeks },
    projects: {
      active: projects.filter((p) => !p.archived_at).length,
      archived: projects.filter((p) => p.archived_at).length,
      list: projects.map((p) => ({
        id: p.id,
        name: p.name,
        environment: p.environment,
        archivedAt: p.archived_at,
        createdAt: p.created_at,
        createdByName: p.created_by_name,
        lastTestAt: p.last_test_at,
        members: {
          red_team_admin: p.admins,
          red_team_tester: p.testers,
          red_team_viewer: p.viewers,
        },
        adminNames: p.admin_names,
        youAreMember: p.you_are_member,
        tests30d: p.tests_30d,
        testsTotal: p.tests_total,
        weekly: p.weekly,
      })),
    },
  });
}
