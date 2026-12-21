-- Role names change to match what people call them.
--   Workspace: project_admin -> red_team_admin (admin and member stay as they are).
--   Project:   admin  -> red_team_admin
--              tester -> red_team_tester
--              viewer -> red_team_viewer
-- audit_log is append-only and is left alone: its old entries keep the names they were written with,
-- and the audit screen reads both.

ALTER TABLE users DROP CONSTRAINT users_role_check;
UPDATE users SET role = 'red_team_admin' WHERE role = 'project_admin';
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('admin', 'red_team_admin', 'member'));

ALTER TABLE project_members DROP CONSTRAINT project_members_role_check;
UPDATE project_members
  SET role = CASE role
    WHEN 'admin' THEN 'red_team_admin'
    WHEN 'tester' THEN 'red_team_tester'
    ELSE 'red_team_viewer'
  END;
ALTER TABLE project_members
  ADD CONSTRAINT project_members_role_check
  CHECK (role IN ('red_team_admin', 'red_team_tester', 'red_team_viewer'));
ALTER TABLE project_members ALTER COLUMN role SET DEFAULT 'red_team_viewer';
