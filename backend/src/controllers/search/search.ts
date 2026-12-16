import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ACCESSIBLE_PROJECT_IDS } from '../../services/projects/project.service.js';
import { query } from '../../shared/config/database.js';
import { searchQuerySchema } from '../../validators/accounts.validators.js';

const PER_KIND = 6;

/** Finds projects, findings and campaigns by name or code, only in projects the user may open. */
export default async function search(req: Request, res: Response): Promise<void> {
  const user = (req as AuthedRequest).user;
  const { q } = searchQuerySchema.parse(req.query);
  const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const member = ACCESSIBLE_PROJECT_IDS;
  const [projects, findings, campaigns] = await Promise.all([
    query<{ id: string; name: string; environment: string }>(
      `SELECT id, name, environment FROM projects
       WHERE archived_at IS NULL AND id IN (${member}) AND name ILIKE $2
       ORDER BY name LIMIT ${PER_KIND}`,
      [user.id, like],
    ),
    query<{
      id: string;
      code: string;
      title: string;
      severity: string;
      status: string;
      project_id: string;
      project_name: string;
    }>(
      `SELECT f.id, f.code, f.title, f.severity, f.status, f.project_id, p.name AS project_name
       FROM findings f JOIN projects p ON p.id = f.project_id
       WHERE f.project_id IN (${member}) AND (f.code ILIKE $2 OR f.title ILIKE $2)
       ORDER BY f.created_at DESC LIMIT ${PER_KIND}`,
      [user.id, like],
    ),
    query<{
      id: string;
      code: string;
      name: string;
      status: string;
      project_id: string;
      project_name: string;
    }>(
      `SELECT c.id, c.code, c.name, c.status, c.project_id, p.name AS project_name
       FROM campaigns c JOIN projects p ON p.id = c.project_id
       WHERE c.project_id IN (${member}) AND (c.code ILIKE $2 OR c.name ILIKE $2)
       ORDER BY c.created_at DESC LIMIT ${PER_KIND}`,
      [user.id, like],
    ),
  ]);
  res.json({
    projects: projects.map((p) => ({ id: p.id, name: p.name, environment: p.environment })),
    findings: findings.map((f) => ({
      id: f.id,
      code: f.code,
      title: f.title,
      severity: f.severity,
      status: f.status,
      projectId: f.project_id,
      projectName: f.project_name,
    })),
    campaigns: campaigns.map((c) => ({
      id: c.id,
      code: c.code,
      name: c.name,
      status: c.status,
      projectId: c.project_id,
      projectName: c.project_name,
    })),
  });
}
