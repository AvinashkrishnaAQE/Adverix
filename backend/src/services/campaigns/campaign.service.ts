import { z } from 'zod';

import { ApiError } from '../../api/middleware/error-handler.js';
import { queryOne } from '../../shared/config/database.js';
import { loadProject } from '../projects/project.service.js';

/** Families the MVP-1 engine can run over the API channel. */
export const ENGINE_FAMILIES = ['A1', 'A3'];

export const CAMPAIGN_COLUMNS = `id, code, name, status, families, channel, use_library, use_rules, use_mutations,
  variations_per_seed, max_attacks, repro_runs, retries_on_refusal, budget_usd, spent_usd, attacks_planned, attacks_sent, breaches,
  held, inconclusive, errors, forge_model, judge_model, roe, signed_off_name, signed_off_at, stop_requested,
  stop_reason, error, created_at, started_at, finished_at`;

export type CampaignSummary = { id: string; status: string; code: string } & Record<
  string,
  unknown
>;

/** Loads a campaign of a project the user is a member of; 404 otherwise. */
export async function loadCampaign(projectId: string, campaignId: string, userId: string) {
  const p = await loadProject(projectId, userId);
  if (!z.string().uuid().safeParse(campaignId).success) throw ApiError.notFound('Campaign');
  const c = await queryOne<CampaignSummary>(
    `SELECT ${CAMPAIGN_COLUMNS} FROM campaigns WHERE id = $1 AND project_id = $2`,
    [campaignId, p.id],
  );
  if (!c) throw ApiError.notFound('Campaign');
  return { p, c };
}
