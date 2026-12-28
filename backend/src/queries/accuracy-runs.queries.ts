/** Every query on the accuracy_runs table (checks of the judge against human labels). */
import { queryOne } from '../shared/config/database.js';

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
