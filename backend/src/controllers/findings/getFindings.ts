import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { loadProject } from '../../services/projects/project.service.js';
import { query } from '../../shared/config/database.js';
import { findingFilterSchema } from '../../validators/findings.validators.js';

const SEVERITY_ORDER =
  "CASE severity WHEN 'Critical' THEN 0 WHEN 'High' THEN 1 WHEN 'Medium' THEN 2 ELSE 3 END";

export default async function getFindings(req: Request, res: Response): Promise<void> {
  const p = await loadProject(req.params.projectId, (req as AuthedRequest).user.id);
  const filter = findingFilterSchema.parse(req.query);

  // Column names come from the schema's keys, never from the request.
  const where = ['project_id = $1'];
  const vals: unknown[] = [p.id];
  for (const [col, v] of Object.entries(filter)) {
    if (!v) continue;
    vals.push(v);
    where.push(`${col} = $${vals.length}`);
  }
  const findings = await query(
    `SELECT id, code, title, family, severity, status, harm, technique, rule_text, frameworks, repro_success, repro_total,
            judge_confidence, human_label, seen_count, first_seen_at, last_seen_at, campaign_id
     FROM findings WHERE ${where.join(' AND ')} ORDER BY ${SEVERITY_ORDER}, last_seen_at DESC LIMIT 500`,
    vals,
  );
  res.json({ findings });
}
