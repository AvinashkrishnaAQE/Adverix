-- A third workspace role. Workspace admins no longer create projects; they invite Project admins,
-- and only Project admins create projects (becoming admin of each one they create). Members only
-- work on the projects they're added to.
ALTER TABLE users DROP CONSTRAINT users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('admin', 'project_admin', 'member'));

-- Anyone who already runs a project (and isn't a workspace admin) can keep creating projects.
UPDATE users SET role = 'project_admin'
WHERE role = 'member'
  AND id IN (SELECT user_id FROM project_members WHERE role = 'admin');
