import { describe, expect, it } from 'vitest';

import { can, canCreateProjects, lockReason, withArticle } from '@/lib/roles';

describe('canCreateProjects', () => {
  it('lets only Red team admins create projects', () => {
    expect(canCreateProjects('red_team_admin')).toBe(true);
    expect(canCreateProjects('admin')).toBe(false);
    expect(canCreateProjects('member')).toBe(false);
    expect(canCreateProjects(undefined)).toBe(false);
  });
});

describe('can', () => {
  it('lets admins and testers work, and only admins manage', () => {
    expect(can({ role: 'red_team_admin' }, 'work')).toBe(true);
    expect(can({ role: 'red_team_admin' }, 'manage')).toBe(true);
    expect(can({ role: 'red_team_tester' }, 'work')).toBe(true);
    expect(can({ role: 'red_team_tester' }, 'manage')).toBe(false);
    expect(can({ role: 'red_team_viewer' }, 'work')).toBe(false);
  });

  it('refuses when there is no project or role', () => {
    expect(can(null, 'work')).toBe(false);
    expect(can(undefined, 'manage')).toBe(false);
  });
});

describe('lockReason', () => {
  it('is null when the action is allowed', () => {
    expect(lockReason({ role: 'red_team_tester', archivedAt: null }, 'work')).toBeNull();
    expect(lockReason(null, 'work')).toBeNull();
  });

  it('explains an archived project first', () => {
    expect(lockReason({ role: 'red_team_admin', archivedAt: '2026-12-01' }, 'work')).toContain(
      'archived',
    );
  });

  it('names up to two admins to ask', () => {
    const r = lockReason({ role: 'red_team_viewer', archivedAt: null }, 'work', [
      'Ana',
      'Bo',
      'Cy',
    ]);
    expect(r).toContain('Ask Ana or Bo');
    expect(r).not.toContain('Cy');
  });

  it('says only Red team admins can manage', () => {
    expect(lockReason({ role: 'red_team_tester', archivedAt: null }, 'manage')).toBe(
      'Only Red team admins can do this. Ask a Red team admin if you need it done.',
    );
  });
});

describe('withArticle', () => {
  it('picks a or an', () => {
    expect(withArticle('Red team tester')).toBe('a Red team tester');
    expect(withArticle('Admin')).toBe('an Admin');
  });
});
