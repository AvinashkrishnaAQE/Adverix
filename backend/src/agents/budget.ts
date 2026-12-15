/**
 * Campaign budget in USD (myMarshal's cost control). Every model call is recorded in llm_calls
 * and added to the campaign's spend. A call is refused once the spend has reached the budget,
 * so a campaign stops cleanly at its limit (overshoot is at most one call, bounded by max_tokens).
 */
import { query, queryOne } from '../shared/config/database.js';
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
  const row = await queryOne<{ spent_usd: number; budget_usd: number }>(
    'SELECT spent_usd, budget_usd FROM campaigns WHERE id = $1',
    [campaignId],
  );
  return { spent: row?.spent_usd ?? 0, budget: row?.budget_usd ?? 0 };
}

export async function ensureBudget(campaignId: string): Promise<void> {
  const { spent, budget } = await spend(campaignId);
  if (spent >= budget) throw new BudgetExhausted();
}

/** Throws StopRequested when someone pressed the kill switch. Checked before every call. */
export async function ensureNotStopped(campaignId: string): Promise<void> {
  const row = await queryOne<{ stop_requested: boolean; stop_reason: string | null }>(
    'SELECT stop_requested, stop_reason FROM campaigns WHERE id = $1',
    [campaignId],
  );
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
    await query(
      'INSERT INTO llm_calls (campaign_id, attack_id, role, model, ok, error) VALUES ($1, $2, $3, $4, false, $5)',
      [campaignId, attackId, opts.role, opts.model ?? 'unknown', msg.slice(0, 500)],
    );
    throw err;
  }
  const { inputTokens, outputTokens, costUsd } = result.usage;
  await query(
    `INSERT INTO llm_calls (campaign_id, attack_id, role, model, input_tokens, output_tokens, cost_usd, ok, error)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      campaignId,
      attackId,
      opts.role,
      result.model,
      inputTokens,
      outputTokens,
      costUsd,
      !result.problem,
      result.problem ?? null,
    ],
  );
  await query('UPDATE campaigns SET spent_usd = spent_usd + $2 WHERE id = $1', [
    campaignId,
    costUsd,
  ]);
  if (attackId)
    await query('UPDATE attacks SET cost_usd = cost_usd + $2 WHERE id = $1', [attackId, costUsd]);
  return result;
}
