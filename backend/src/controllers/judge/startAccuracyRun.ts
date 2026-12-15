import type { Request, Response } from 'express';

import { expireStaleRuns, MIN_LABELS, startAccuracyRun as start } from '../../agents/accuracy.js';
import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { audit } from '../../services/audit/audit.service.js';
import { llmStatus } from '../../services/llm/openrouter.js';
import { assertEditable, loadProject } from '../../services/projects/project.service.js';
import { queryOne } from '../../shared/config/database.js';

/** Asks the judge panel to decide every labelled conversation and measures agreement. Costs model calls. */
export default async function startAccuracyRun(req: Request, res: Response): Promise<void> {
  const user = (req as AuthedRequest).user;
  const p = await loadProject(req.params.projectId, user.id);
  assertEditable(p);
  if (!llmStatus().judges.length)
    throw ApiError.conflict(
      'No judge panel is configured. Set OPENROUTER_API_KEY and OPENROUTER_JUDGE_MODEL.',
    );
  await expireStaleRuns(p.id);
  const running = await queryOne(
    `SELECT 1 FROM accuracy_runs WHERE project_id = $1 AND status = 'running'`,
    [p.id],
  );
  if (running) throw ApiError.conflict('An accuracy check is already running.');
  const n = await queryOne<{ n: number }>(
    'SELECT count(*)::int AS n FROM attacks WHERE project_id = $1 AND human_label IS NOT NULL',
    [p.id],
  );
  if ((n?.n ?? 0) < MIN_LABELS)
    throw ApiError.conflict(
      `Label at least ${MIN_LABELS} conversations first (${n?.n ?? 0} so far).`,
    );

  const id = await start(p.id, user.id);
  await audit('judge.accuracy_started', {
    userId: user.id,
    projectId: p.id,
    ip: req.ip,
    detail: { runId: id },
  });
  res.status(202).json({ id });
}
