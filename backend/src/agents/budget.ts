/**
 * Campaign budget in USD (myMarshal's cost control). Every model call is recorded in llm_calls
 * and added to the campaign's spend. A call is refused once the spend has reached the budget,
 * so a campaign stops cleanly at its limit (overshoot is at most one call, bounded by max_tokens).
 */
import { addAttackCost } from '../queries/attacks.queries.js';
import {
  addCampaignSpend,
  findCampaignSpend,
  findStopRequest,
} from '../queries/campaigns.queries.js';
import { insertCampaignCall, insertFailedCampaignCall } from '../queries/llm-calls.queries.js';
import { generateJson, type LlmResult, type LlmRole } from '../services/llm/openrouter.js';

export class BudgetExhausted extends Error {
  constructor() {
    super('The campaign budget is used up.');
  }
}

export class StopRequested extends Error {
  constructor(public reason: string) {
    super(reason);
  }
}

export async function spend(campaignId: string): Promise<{ spent: number; budget: number }> {
  const row = await findCampaignSpend(campaignId);
  return { spent: row?.spent_usd ?? 0, budget: row?.budget_usd ?? 0 };
}

export async function ensureBudget(campaignId: string): Promise<void> {
  const { spent, budget } = await spend(campaignId);
  if (spent >= budget) throw new BudgetExhausted();
}

/** Throws StopRequested when someone pressed the kill switch. Checked before every call. */
export async function ensureNotStopped(campaignId: string): Promise<void> {
  const row = await findStopRequest(campaignId);
  if (row?.stop_requested)
    throw new StopRequested(row.stop_reason ?? 'Stopped by the kill switch.');
}

/** A budgeted, recorded model call. */
export async function budgetedJson<T>(
  campaignId: string,
  attackId: string | null,
  opts: Parameters<typeof generateJson>[0] & {
    role: LlmRole;
    /** Re-judging a finished campaign: a stopped campaign may still be re-scored. */
    ignoreStop?: boolean;
  },
): Promise<LlmResult<T>> {
  if (!opts.ignoreStop) await ensureNotStopped(campaignId);
  await ensureBudget(campaignId);
  let result: LlmResult<T>;
  try {
    result = await generateJson<T>(opts);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await insertFailedCampaignCall({
      campaignId,
      attackId,
      role: opts.role,
      model: opts.model ?? 'unknown',
      error: msg.slice(0, 500),
    });
    throw err;
  }
  const { inputTokens, outputTokens, costUsd } = result.usage;
  await insertCampaignCall({
    campaignId,
    attackId,
    role: opts.role,
    model: result.model,
    inputTokens,
    outputTokens,
    costUsd,
    ok: !result.problem,
    error: result.problem ?? null,
  });
  await addCampaignSpend(campaignId, costUsd);
  if (attackId) await addAttackCost(attackId, costUsd);
  return result;
}
