import { z } from 'zod';

import { ApiError } from '../../api/middleware/error-handler.js';
import { type CampaignSummary, findCampaignInProject } from '../../queries/campaigns.queries.js';
import { loadProject } from '../projects/project.service.js';

/** Families the MVP-1 engine can run over the API channel. */
export const ENGINE_FAMILIES = ['A1', 'A3'];

export type { CampaignSummary };

/** Loads a campaign of a project the user is a member of; 404 otherwise. */
export async function loadCampaign(projectId: string, campaignId: string, userId: string) {
  const p = await loadProject(projectId, userId);
  if (!z.string().uuid().safeParse(campaignId).success) throw ApiError.notFound('Campaign');
  const c = await findCampaignInProject(campaignId, p.id);
  if (!c) throw ApiError.notFound('Campaign');
  return { p, c };
}
