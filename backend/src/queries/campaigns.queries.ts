/** Every query on the campaigns table. */
import { queryOne } from '../shared/config/database.js';

/** Whether a project has a campaign waiting or running. */
export async function hasActiveCampaign(projectId: string): Promise<boolean> {
  return Boolean(
    await queryOne(
      "SELECT 1 FROM campaigns WHERE project_id = $1 AND status IN ('queued', 'running')",
      [projectId],
    ),
  );
}
