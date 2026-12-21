import type { Project, ProjectRole, Role } from './types';

/** Names people read. "Admin" alone is ambiguous, so the project one says Red team admin. */
export const PROJECT_ROLE_LABEL: Record<ProjectRole, string> = {
  red_team_admin: 'Red team admin',
  red_team_tester: 'Red team tester',
  red_team_viewer: 'Red team viewer',
};

export const WORKSPACE_ROLE_LABEL: Record<Role, string> = {
  admin: 'Workspace admin',
  red_team_admin: 'Red team admin',
  member: 'Member',
};

/** What each workspace role means, in one line. */
export const WORKSPACE_ROLE_SUMMARY: Record<Role, string> = {
  admin: 'Monitors the workspace and invites Red team admins. No access inside projects.',
  red_team_admin: 'Creates projects and invites their team.',
  member: 'Works on the projects a Red team admin adds them to.',
};

/** Only Red team admins create projects; workspace admins and members can't. */
export const canCreateProjects = (role: Role | undefined) => role === 'red_team_admin';

export const CREATE_PROJECT_LOCK: Record<Role, string> = {
  admin: 'Workspace admins don’t create projects. Invite a Red team admin to do it.',
  red_team_admin: '',
  member: 'Only Red team admins can create projects. Ask one to add you to theirs.',
};

/** "a Red team tester", "an Admin": for sentences. */
export function withArticle(label: string): string {
  return `${/^[aeiou]/i.test(label) ? 'an' : 'a'} ${label}`;
}

/** What each project role can and can't do, in plain words, for the "What you can do" panel. */
export const PROJECT_ROLE_ABILITIES: Record<ProjectRole, { can: string[]; cannot: string[] }> = {
  red_team_admin: {
    can: [
      'Look at every test, finding and report',
      'Set up the project and run tests',
      'Mark findings and label conversations',
      'Add people, change their roles, remove them',
      'Archive or restore the project',
    ],
    cannot: [],
  },
  red_team_tester: {
    can: [
      'Look at every test, finding and report',
      'Set up the project and run tests',
      'Mark findings and label conversations',
    ],
    cannot: ['Add or remove people', 'Archive the project'],
  },
  red_team_viewer: {
    can: ['Look at every test, finding and report', 'Download reports'],
    cannot: ['Change the setup', 'Run or stop tests', 'Mark findings or label conversations'],
  },
};

export const PROJECT_ROLE_SUMMARY: Record<ProjectRole, string> = {
  red_team_admin: 'Manages the people and settings, and runs tests.',
  red_team_tester: 'Sets up the project and runs tests.',
  red_team_viewer: 'Looks at results only.',
};

export type Action = 'work' | 'manage';

/** May this person do it on this project? work = change setup or tests; manage = people, archive. */
export function can(project: Pick<Project, 'role'> | undefined | null, action: Action): boolean {
  const role = project?.role;
  if (!role) return false;
  return action === 'manage' ? role === 'red_team_admin' : role !== 'red_team_viewer';
}

/**
 * Why a locked button is locked, in one sentence, naming who to ask when we know.
 * Returns null when the action is allowed.
 */
export function lockReason(
  project: Pick<Project, 'role' | 'archivedAt'> | undefined | null,
  action: Action,
  admins: string[] = [],
): string | null {
  if (!project) return null;
  if (project.archivedAt && action === 'work')
    return 'This project is archived, so nothing can change. A Red team admin can restore it.';
  if (can(project, action)) return null;
  const ask = admins.length ? `Ask ${admins.slice(0, 2).join(' or ')}` : 'Ask a Red team admin';
  return action === 'manage'
    ? `Only Red team admins can do this. ${ask} if you need it done.`
    : `You're a Red team viewer here, so you can look but not change anything. ${ask} to make you a Red team tester.`;
}
