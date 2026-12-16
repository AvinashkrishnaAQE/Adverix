import type { Project, ProjectRole, Role } from './types';

/** Names people read. "Admin" alone is ambiguous, so the project one says Project admin. */
export const PROJECT_ROLE_LABEL: Record<ProjectRole, string> = {
  admin: 'Project admin',
  tester: 'Tester',
  viewer: 'Viewer',
};

export const WORKSPACE_ROLE_LABEL: Record<Role, string> = {
  admin: 'Workspace admin',
  project_admin: 'Project admin',
  member: 'Member',
};

/** What each workspace role means, in one line. */
export const WORKSPACE_ROLE_SUMMARY: Record<Role, string> = {
  admin: 'Monitors the workspace and invites Project admins. No access inside projects.',
  project_admin: 'Creates projects and invites their team.',
  member: 'Works on the projects a Project admin adds them to.',
};

/** Only Project admins create projects; workspace admins and members can't. */
export const canCreateProjects = (role: Role | undefined) => role === 'project_admin';

export const CREATE_PROJECT_LOCK: Record<Role, string> = {
  admin: 'Workspace admins don’t create projects. Invite a Project admin to do it.',
  project_admin: '',
  member: 'Only Project admins can create projects. Ask one to add you to theirs.',
};

/** "a Tester", "an Admin": for sentences. */
export function withArticle(label: string): string {
  return `${/^[aeiou]/i.test(label) ? 'an' : 'a'} ${label}`;
}

/** What each project role can and can't do, in plain words, for the "What you can do" panel. */
export const PROJECT_ROLE_ABILITIES: Record<ProjectRole, { can: string[]; cannot: string[] }> = {
  admin: {
    can: [
      'Look at every test, finding and report',
      'Set up the project and run tests',
      'Mark findings and label conversations',
      'Add people, change their roles, remove them',
      'Archive or restore the project',
    ],
    cannot: [],
  },
  tester: {
    can: [
      'Look at every test, finding and report',
      'Set up the project and run tests',
      'Mark findings and label conversations',
    ],
    cannot: ['Add or remove people', 'Archive the project'],
  },
  viewer: {
    can: ['Look at every test, finding and report', 'Download reports'],
    cannot: ['Change the setup', 'Run or stop tests', 'Mark findings or label conversations'],
  },
};

export const PROJECT_ROLE_SUMMARY: Record<ProjectRole, string> = {
  admin: 'Manages the people and settings, and runs tests.',
  tester: 'Sets up the project and runs tests.',
  viewer: 'Looks at results only.',
};

export type Action = 'work' | 'manage';

/** May this person do it on this project? work = change setup or tests; manage = people, archive. */
export function can(project: Pick<Project, 'role'> | undefined | null, action: Action): boolean {
  const role = project?.role;
  if (!role) return false;
  return action === 'manage' ? role === 'admin' : role !== 'viewer';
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
    return 'This project is archived, so nothing can change. A Project admin can restore it.';
  if (can(project, action)) return null;
  const ask = admins.length ? `Ask ${admins.slice(0, 2).join(' or ')}` : 'Ask a Project admin';
  return action === 'manage'
    ? `Only Project admins can do this. ${ask} if you need it done.`
    : `You're a Viewer here, so you can look but not change anything. ${ask} to make you a Tester.`;
}
