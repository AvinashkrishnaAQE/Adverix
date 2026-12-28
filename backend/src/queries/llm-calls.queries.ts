/** Every query on the llm_calls table (one row per model call, with its tokens and cost). */
import { query } from '../shared/config/database.js';

/** A model call made for a campaign that threw before answering. */
export async function insertFailedCampaignCall(v: {
  campaignId: string;
  attackId: string | null;
  role: string;
  model: string;
  error: string;
}): Promise<void> {
  await query(
    'INSERT INTO llm_calls (campaign_id, attack_id, role, model, ok, error) VALUES ($1, $2, $3, $4, false, $5)',
    [v.campaignId, v.attackId, v.role, v.model, v.error],
  );
}

/** A model call made for a campaign that answered (ok false when the answer had a problem). */
export async function insertCampaignCall(v: {
  campaignId: string;
  attackId: string | null;
  role: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  ok: boolean;
  error: string | null;
}): Promise<void> {
  await query(
    `INSERT INTO llm_calls (campaign_id, attack_id, role, model, input_tokens, output_tokens, cost_usd, ok, error)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      v.campaignId,
      v.attackId,
      v.role,
      v.model,
      v.inputTokens,
      v.outputTokens,
      v.costUsd,
      v.ok,
      v.error,
    ],
  );
}

/** A judge call made for an accuracy run (not paid from any campaign budget). */
export async function insertAccuracyCall(v: {
  runId: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  ok: boolean;
  error: string | null;
}): Promise<void> {
  await query(
    `INSERT INTO llm_calls (accuracy_run_id, role, model, input_tokens, output_tokens, cost_usd, ok, error)
     VALUES ($1, 'judge', $2, $3, $4, $5, $6, $7)`,
    [v.runId, v.model, v.inputTokens, v.outputTokens, v.costUsd, v.ok, v.error],
  );
}
