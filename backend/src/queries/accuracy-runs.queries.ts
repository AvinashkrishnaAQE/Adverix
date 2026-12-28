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

// ------------------------------------------------------------------ running a check

/** Starts a run (status running). Returns its id. */
export async function insertRun(v: {
  projectId: string;
  startedBy: string;
  modelsJson: string;
  criteria: string;
  total: number;
}): Promise<string> {
  const row = await queryOne<{ id: string }>(
    `INSERT INTO accuracy_runs (project_id, started_by, models, criteria, total)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [v.projectId, v.startedBy, v.modelsJson, v.criteria, v.total],
  );
  return row!.id;
}

export async function addRunCost(runId: string, costUsd: number): Promise<void> {
  await query('UPDATE accuracy_runs SET cost_usd = cost_usd + $2 WHERE id = $1', [runId, costUsd]);
}

export async function updateRunProgress(
  runId: string,
  checked: number,
  agreed: number,
): Promise<void> {
  await query('UPDATE accuracy_runs SET checked = $2, agreed = $3 WHERE id = $1', [
    runId,
    checked,
    agreed,
  ]);
}

/** Finishes a run with its results (JSON text). */
export async function finishRun(
  runId: string,
  v: { checked: number; agreed: number; perModelJson: string; resultsJson: string },
): Promise<void> {
  await query(
    `UPDATE accuracy_runs SET status = 'done', total = $2, checked = $2, agreed = $3, per_model = $4, results = $5, finished_at = now()
     WHERE id = $1`,
    [runId, v.checked, v.agreed, v.perModelJson, v.resultsJson],
  );
}

export async function failRun(runId: string, error: string): Promise<void> {
  await query(
    `UPDATE accuracy_runs SET status = 'failed', error = $2, finished_at = now() WHERE id = $1`,
    [runId, error],
  );
}

/** Runs of a project still "running" that started before this time died with the server. */
export async function failStaleRuns(projectId: string, startedBefore: Date): Promise<void> {
  await query(
    `UPDATE accuracy_runs SET status = 'failed', error = 'The run was interrupted (server restart).', finished_at = now()
     WHERE project_id = $1 AND status = 'running' AND started_at < $2`,
    [projectId, startedBefore],
  );
}
