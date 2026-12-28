import type { Request, Response } from 'express';

import { expireStaleRuns, MIN_LABELS, startAccuracyRun as start } from '../../agents/accuracy.js';
import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { audit } from '../../services/audit/audit.service.js';
import { llmStatus } from '../../services/llm/openrouter.js';
import { assertEditable, loadProject } from '../../services/projects/project.service.js';
import { hasRunningRun } from '../../queries/accuracy-runs.queries.js';
import { countLabelledAttacks } from '../../queries/attacks.queries.js';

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
  if (await hasRunningRun(p.id)) throw ApiError.conflict('An accuracy check is already running.');
  const labelled = await countLabelledAttacks(p.id);
  if (labelled < MIN_LABELS)
    throw ApiError.conflict(
      `Label at least ${MIN_LABELS} conversations first (${labelled} so far).`,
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
