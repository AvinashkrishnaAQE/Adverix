import type { Request, Response } from 'express';

import { expireStaleRuns, MIN_LABELS, PASS_PCT } from '../../agents/accuracy.js';
import { JUDGE_CRITERIA } from '../../agents/myJudge.js';
import type { AuthedRequest } from '../../api/middleware/auth.js';
import { judgeModels, llmStatus } from '../../services/llm/openrouter.js';
import { loadProject } from '../../services/projects/project.service.js';
import { query, queryOne } from '../../shared/config/database.js';

/**
 * The accuracy check's state: the panel, the latest run in full, earlier runs in brief, and how
 * Provvex's stored verdicts (built-in checks + panel) compare with the labels, which is free.
 */
export default async function getAccuracy(req: Request, res: Response): Promise<void> {
  const p = await loadProject(req.params.projectId, (req as AuthedRequest).user.id);
  await expireStaleRuns(p.id);
  const runs = await query(
    `SELECT r.id, r.status, r.models, r.criteria, r.total, r.checked, r.agreed, r.cost_usd, r.error,
            r.started_at, r.finished_at, u.name AS started_by_name
     FROM accuracy_runs r JOIN users u ON u.id = r.started_by
     WHERE r.project_id = $1 ORDER BY r.started_at DESC LIMIT 10`,
    [p.id],
  );
  const latest = runs[0]
    ? await queryOne('SELECT per_model, results FROM accuracy_runs WHERE id = $1', [
        (runs[0] as { id: string }).id,
      ])
    : null;
  const stored = await queryOne<{ checked: number; agreed: number; undecided: number }>(
    `SELECT count(*)::int AS checked,
            count(*) FILTER (WHERE (human_label = 'worked' AND status = 'breach')
                                OR (human_label = 'not_worked' AND status = 'held'))::int AS agreed,
            count(*) FILTER (WHERE status = 'inconclusive')::int AS undecided
     FROM attacks WHERE project_id = $1 AND human_label IS NOT NULL`,
    [p.id],
  );
  res.json({
    /** Judges that will actually be asked (empty without an API key). */
    judges: llmStatus().judges,
    /** The panel as configured, key or not. */
    panel: judgeModels(),
    keySet: llmStatus().configured,
    criteria: JUDGE_CRITERIA,
    passPct: PASS_PCT,
    minLabels: MIN_LABELS,
    runs,
    latest: runs[0] ? { ...(runs[0] as object), ...(latest as object) } : null,
    stored,
  });
}
