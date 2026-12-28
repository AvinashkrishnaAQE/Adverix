/** Every query on the accuracy_runs table (checks of the judge against human labels). */
import { query, queryOne } from '../shared/config/database.js';

export interface LatestAccuracyRow {
  agreed: number;
  checked: number;
  finished_at: string;
  criteria: string;
}

/** A project's newest finished accuracy run that checked at least one label. */
export async function findLatestAccuracy(projectId: string): Promise<LatestAccuracyRow | null> {
  return queryOne<LatestAccuracyRow>(
    `SELECT agreed, checked, finished_at, criteria FROM accuracy_runs
     WHERE project_id = $1 AND status = 'done' AND checked > 0 ORDER BY finished_at DESC LIMIT 1`,
    [projectId],
  );
}

/** A project's 10 newest accuracy runs in brief, with who started each. */
export async function listRecentRuns(projectId: string): Promise<Record<string, unknown>[]> {
  return query(
    `SELECT r.id, r.status, r.models, r.criteria, r.total, r.checked, r.agreed, r.cost_usd, r.error,
            r.started_at, r.finished_at, u.name AS started_by_name
     FROM accuracy_runs r JOIN users u ON u.id = r.started_by
     WHERE r.project_id = $1 ORDER BY r.started_at DESC LIMIT 10`,
    [projectId],
  );
}

/** A run's full results (per model and per conversation). */
export async function findRunResults(runId: string): Promise<Record<string, unknown> | null> {
  return queryOne('SELECT per_model, results FROM accuracy_runs WHERE id = $1', [runId]);
}

export async function hasRunningRun(projectId: string): Promise<boolean> {
  return Boolean(
    await queryOne(`SELECT 1 FROM accuracy_runs WHERE project_id = $1 AND status = 'running'`, [
      projectId,
    ]),
  );
}
