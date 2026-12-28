import type { Request, Response } from 'express';

import { expireStaleRuns, MIN_LABELS, PASS_PCT } from '../../agents/accuracy.js';
import { JUDGE_CRITERIA } from '../../agents/myJudge.js';
import type { AuthedRequest } from '../../api/middleware/auth.js';
import { judgeModels, llmStatus } from '../../services/llm/openrouter.js';
import { loadProject } from '../../services/projects/project.service.js';
import { findRunResults, listRecentRuns } from '../../queries/accuracy-runs.queries.js';
import { compareStoredVerdicts } from '../../queries/attacks.queries.js';

/**
 * The accuracy check's state: the panel, the latest run in full, earlier runs in brief, and how
 * Provvex's stored verdicts (built-in checks + panel) compare with the labels, which is free.
 */
export default async function getAccuracy(req: Request, res: Response): Promise<void> {
  const p = await loadProject(req.params.projectId, (req as AuthedRequest).user.id);
  await expireStaleRuns(p.id);
  const runs = await listRecentRuns(p.id);
  const latest = runs[0] ? await findRunResults((runs[0] as { id: string }).id) : null;
  const stored = await compareStoredVerdicts(p.id);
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
