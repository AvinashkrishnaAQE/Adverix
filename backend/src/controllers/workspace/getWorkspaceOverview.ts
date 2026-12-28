import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { countWeeklyTests } from '../../queries/campaigns.queries.js';
import { listProjectOverview } from '../../queries/projects.queries.js';
import { countPeople, listUsersOverview } from '../../queries/users.queries.js';

/**
 * Workspace monitoring (workspace admins only): how many projects and people there are, and for
 * each project its members by role, its Red team admins and two dates. Numbers and names only:
 * nothing from inside a project (setup, tests, findings) is ever returned here.
 */
export default async function getWorkspaceOverview(req: Request, res: Response): Promise<void> {
  const me = (req as AuthedRequest).user;
  const people = await countPeople();
  const projects = await listProjectOverview(me.id);
  // Everyone, for the people breakdown, waiting invites and recent sign-ins. Names and dates only.
  const users = await listUsersOverview();
  const allowed = users.filter((u) => u.is_active);
  // How many tests started each week over the last 12 weeks: counts only, no results.
  const weeks = await countWeeklyTests();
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
