import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { searchCampaigns } from '../../queries/campaigns.queries.js';
import { searchFindings } from '../../queries/findings.queries.js';
import { searchProjects } from '../../queries/projects.queries.js';
import { searchQuerySchema } from '../../validators/accounts.validators.js';

const PER_KIND = 6;

/** Finds projects, findings and campaigns by name or code, only in projects the user may open. */
export default async function search(req: Request, res: Response): Promise<void> {
  const user = (req as AuthedRequest).user;
  const { q } = searchQuerySchema.parse(req.query);
  const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const [projects, findings, campaigns] = await Promise.all([
    searchProjects(user.id, like, PER_KIND),
    searchFindings(user.id, like, PER_KIND),
    searchCampaigns(user.id, like, PER_KIND),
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
