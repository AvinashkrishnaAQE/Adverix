-- Roles move from the workspace to each project.
--   Workspace: admin (sees and manages every project, adds people to Adverix) or member.
--   Project:   admin (manages its people and settings), tester (sets up and runs tests), viewer.
-- Everyone keeps the access they had: workspace admins stay admins and Project admins on their
-- projects; testers and viewers become members with the same role on every project they were on.

ALTER TABLE users DROP CONSTRAINT users_role_check;
UPDATE users SET role = 'member' WHERE role IN ('tester', 'viewer');
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('admin', 'member'));
ALTER TABLE users ALTER COLUMN role SET DEFAULT 'member';

ALTER TABLE project_members DROP CONSTRAINT project_members_role_check;
UPDATE project_members
  SET role = CASE role WHEN 'owner' THEN 'admin' WHEN 'editor' THEN 'tester' ELSE 'viewer' END;
ALTER TABLE project_members
  ADD CONSTRAINT project_members_role_check CHECK (role IN ('admin', 'tester', 'viewer'));
ALTER TABLE project_members ALTER COLUMN role SET DEFAULT 'viewer';

-- Who added each person, for the project's People tab.
ALTER TABLE project_members ADD COLUMN added_by uuid REFERENCES users (id);
CREATE INDEX project_members_project_idx ON project_members (project_id);
