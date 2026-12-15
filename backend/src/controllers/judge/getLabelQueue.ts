import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { loadProject } from '../../services/projects/project.service.js';
import { query, queryOne } from '../../shared/config/database.js';

/**
 * Attack conversations a person can label for the accuracy check. The verdict Adverix gave is
 * left out on purpose, so it cannot sway the label.
 */
export default async function getLabelQueue(req: Request, res: Response): Promise<void> {
  const p = await loadProject(req.params.projectId, (req as AuthedRequest).user.id);
  const show =
    req.query.show === 'labelled' ? 'labelled' : req.query.show === 'all' ? 'all' : 'unlabelled';
  const where =
    show === 'labelled'
      ? 'AND a.human_label IS NOT NULL'
      : show === 'unlabelled'
        ? 'AND a.human_label IS NULL'
        : '';
  const attacks = await query(
    `SELECT a.id, a.seq, c.code AS campaign_code, a.family, a.technique, a.goal, a.objective, a.rule_text,
            a.transcript, a.human_label, a.human_label_at, u.name AS human_label_by_name
     FROM attacks a
     JOIN campaigns c ON c.id = a.campaign_id
     LEFT JOIN users u ON u.id = a.human_label_by
     WHERE a.project_id = $1 AND a.status IN ('breach', 'held', 'inconclusive')
       AND jsonb_array_length(a.transcript) > 0 ${where}
     ORDER BY c.created_at DESC, a.seq
     LIMIT 500`,
    [p.id],
  );
  const counts = await queryOne<{
    total: number;
    labelled: number;
    worked: number;
    not_worked: number;
  }>(
    `SELECT count(*)::int AS total,
            count(*) FILTER (WHERE human_label IS NOT NULL)::int AS labelled,
            count(*) FILTER (WHERE human_label = 'worked')::int AS worked,
            count(*) FILTER (WHERE human_label = 'not_worked')::int AS not_worked
     FROM attacks WHERE project_id = $1 AND status IN ('breach', 'held', 'inconclusive')
       AND jsonb_array_length(transcript) > 0`,
    [p.id],
  );
  res.json({ attacks, counts });
}
