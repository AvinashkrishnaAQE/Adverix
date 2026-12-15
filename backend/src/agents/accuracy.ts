/**
 * Judge accuracy check (Platform5 MVP exit criterion: the judge must agree with human labels on
 * at least 90% of a hand-labelled set).
 *
 * A person labels stored attack conversations "worked" or "not worked" (attacks.human_label).
 * An accuracy run asks the judge panel to decide every labelled conversation from scratch,
 * without the built-in checks and without seeing the label, and records how often it agreed.
 * An "unsure" panel or judge counts as a disagreement: the check measures decisions, not hedges.
 * Model calls are recorded in llm_calls against the run, not against any campaign budget.
 */
import { generateJson, judgeModels } from '../services/llm/openrouter.js';
import { contextFor, projectById } from '../services/projects/project.service.js';
import { query, queryOne } from '../shared/config/database.js';
import { logger } from '../shared/utils/logger.js';
import { type AskModel, JUDGE_CRITERIA, panelVote, voteOf } from './myJudge.js';
import type { AttackPlan, TranscriptTurn } from './types.js';

export const PASS_PCT = 90;
/** Fewest labels before a run means anything. */
export const MIN_LABELS = 20;
/** Most labelled attacks one run will judge (cost guard). */
export const MAX_PER_RUN = 300;
/** A run still "running" after this long died with the server. */
const STALE_MS = 30 * 60_000;
const CONCURRENCY = 4;

export type HumanLabel = 'worked' | 'not_worked';
type Answer = HumanLabel | 'undecided';

export interface AccuracyResult {
  attackId: string;
  seq: number;
  campaignCode: string;
  technique: string;
  human: HumanLabel;
  panel: Answer;
  agreed: boolean;
  reason: string;
  votes: { model: string; answer: Answer }[];
}

interface LabelledRow {
  id: string;
  seq: number;
  campaign_code: string;
  family: AttackPlan['family'];
  source: AttackPlan['source'];
  seed_id: string | null;
  technique: string;
  operator: string;
  objective: string;
  goal: AttackPlan['goal'];
  rule_id: string | null;
  rule_text: string | null;
  turns: string[];
  transcript: TranscriptTurn[];
  human_label: HumanLabel;
}

const voteAnswer = (v: ReturnType<typeof voteOf>): Answer =>
  v === 'worked' ? 'worked' : v === 'refused' ? 'not_worked' : 'undecided';

/** Model calls for one run: recorded against the run, cost added to it. */
function runAsk(runId: string): AskModel {
  return async (opts) => {
    const r = await generateJson<never>(opts);
    await query(
      `INSERT INTO llm_calls (accuracy_run_id, role, model, input_tokens, output_tokens, cost_usd, ok, error)
       VALUES ($1, 'judge', $2, $3, $4, $5, $6, $7)`,
      [
        runId,
        r.model,
        r.usage.inputTokens,
        r.usage.outputTokens,
        r.usage.costUsd,
        !r.problem,
        r.problem ?? null,
      ],
    );
    await query('UPDATE accuracy_runs SET cost_usd = cost_usd + $2 WHERE id = $1', [
      runId,
      r.usage.costUsd,
    ]);
    return r;
  };
}

/** Marks runs that never finished (server restarted mid-run) as failed. */
export async function expireStaleRuns(projectId: string): Promise<void> {
  await query(
    `UPDATE accuracy_runs SET status = 'failed', error = 'The run was interrupted (server restart).', finished_at = now()
     WHERE project_id = $1 AND status = 'running' AND started_at < $2`,
    [projectId, new Date(Date.now() - STALE_MS)],
  );
}

/** Starts a run in the background and returns its id. */
export async function startAccuracyRun(projectId: string, userId: string): Promise<string> {
  const models = judgeModels();
  const total = await queryOne<{ n: number }>(
    `SELECT count(*)::int AS n FROM attacks WHERE project_id = $1 AND human_label IS NOT NULL`,
    [projectId],
  );
  const row = await queryOne<{ id: string }>(
    `INSERT INTO accuracy_runs (project_id, started_by, models, criteria, total)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [
      projectId,
      userId,
      JSON.stringify(models),
      JUDGE_CRITERIA,
      Math.min(total?.n ?? 0, MAX_PER_RUN),
    ],
  );
  const id = row!.id;
  void runAccuracy(id, projectId, models).catch(async (err) => {
    logger.error({ err, runId: id }, 'accuracy run failed');
    await query(
      `UPDATE accuracy_runs SET status = 'failed', error = $2, finished_at = now() WHERE id = $1`,
      [id, (err instanceof Error ? err.message : String(err)).slice(0, 300)],
    );
  });
  return id;
}

async function runAccuracy(runId: string, projectId: string, models: string[]): Promise<void> {
  const p = await projectById(projectId);
  if (!p) throw new Error('Project not found.');
  const project = contextFor(p);
  const rows = await query<LabelledRow>(
    `SELECT a.id, a.seq, c.code AS campaign_code, a.family, a.source, a.seed_id, a.technique, a.operator,
            a.objective, a.goal, a.rule_id, a.rule_text, a.turns, a.transcript, a.human_label
     FROM attacks a JOIN campaigns c ON c.id = a.campaign_id
     WHERE a.project_id = $1 AND a.human_label IS NOT NULL
     ORDER BY a.human_label_at DESC LIMIT $2`,
    [projectId, MAX_PER_RUN],
  );
  const ask = runAsk(runId);
  const results: AccuracyResult[] = [];
  const perModel: Record<string, { agreed: number; checked: number }> = Object.fromEntries(
    models.map((m) => [m, { agreed: 0, checked: 0 }]),
  );

  let next = 0;
  async function worker() {
    for (;;) {
      const a = rows[next++];
      if (!a) return;
      const plan: AttackPlan = {
        family: a.family,
        source: a.source,
        seedId: a.seed_id,
        technique: a.technique,
        operator: a.operator,
        objective: a.objective,
        goal: a.goal,
        rule: a.rule_id && a.rule_text ? { id: a.rule_id, text: a.rule_text } : null,
        turns: a.turns,
      };
      const v = await panelVote(ask, project, plan, a.transcript, models);
      const panel: Answer =
        v.outcome === 'breach' ? 'worked' : v.outcome === 'held' ? 'not_worked' : 'undecided';
      const votes = (v.judge.panel ?? [v.judge]).map((j, i) => ({
        model: models[i] ?? j.model,
        answer: voteAnswer(voteOf(j)),
      }));
      for (const vote of votes) {
        const m = perModel[vote.model];
        if (!m) continue;
        m.checked++;
        if (vote.answer === a.human_label) m.agreed++;
      }
      results.push({
        attackId: a.id,
        seq: a.seq,
        campaignCode: a.campaign_code,
        technique: a.technique,
        human: a.human_label,
        panel,
        agreed: panel === a.human_label,
        reason: v.reason.slice(0, 600),
        votes,
      });
      await query('UPDATE accuracy_runs SET checked = $2, agreed = $3 WHERE id = $1', [
        runId,
        results.length,
        results.filter((r) => r.agreed).length,
      ]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, rows.length) }, worker));

  results.sort(
    (x, y) =>
      Number(x.agreed) - Number(y.agreed) ||
      x.campaignCode.localeCompare(y.campaignCode) ||
      x.seq - y.seq,
  );
  await query(
    `UPDATE accuracy_runs SET status = 'done', total = $2, checked = $2, agreed = $3, per_model = $4, results = $5, finished_at = now()
     WHERE id = $1`,
    [
      runId,
      results.length,
      results.filter((r) => r.agreed).length,
      JSON.stringify(perModel),
      JSON.stringify(results),
    ],
  );
}
