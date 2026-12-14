/**
 * myMarshal: the campaign orchestrator. Runs one campaign end to end:
 *   authorisation -> plan (myForge) -> for each attack: deliver (myStrike), record (myTrace),
 *   judge (myJudge); for each break: replay in fresh sessions, score and file a finding (myScore).
 * It enforces the rules of engagement: written authorisation, USD budget, request rate and the
 * kill switch (checked before every call to the target or a model).
 */
import { query, queryOne } from '../shared/config/database.js';
import { logger } from '../shared/utils/logger.js';
import {
  assertAuthorised,
  contextFor,
  NotAuthorised,
  projectById,
} from '../services/projects/project.service.js';
import { BudgetExhausted, StopRequested } from './budget.js';
import { planAttacks } from './myForge.js';
import { judge } from './myJudge.js';
import { recordFinding, severity } from './myScore.js';
import { deliver, RateLimiter } from './myStrike.js';
import { event, evidenceBundle, type ReproRun } from './myTrace.js';
import type { AttackPlan, ProjectContext, Verdict } from './types.js';
import { VERDICT_LABEL } from './types.js';

interface CampaignRow {
  id: string;
  project_id: string;
  code: string;
  status: string;
  families: string[];
  use_library: boolean;
  use_rules: boolean;
  use_mutations: boolean;
  variations_per_seed: number;
  max_attacks: number;
  repro_runs: number;
  forge_model: string | null;
  judge_model: string | null;
}

type FinalStatus = 'completed' | 'stopped' | 'budget_exhausted' | 'failed';

async function finish(id: string, status: FinalStatus, message: string, error?: string) {
  await query(
    `UPDATE campaigns SET status = $2, finished_at = now(), error = $3,
       stop_reason = CASE WHEN $2 IN ('stopped', 'budget_exhausted') THEN $4 ELSE stop_reason END
     WHERE id = $1`,
    [id, status, error ?? null, message],
  );
  await event(
    id,
    'myMarshal',
    status === 'completed' ? 'info' : status === 'failed' ? 'error' : 'warn',
    message,
  );
}

/** Recomputes a campaign's sent / breach / held / inconclusive / error totals from its attacks. */
export async function counters(id: string) {
  await query(
    `UPDATE campaigns c SET
       attacks_sent = s.sent, breaches = s.breach, held = s.held, inconclusive = s.inconclusive, errors = s.error
     FROM (SELECT count(*) FILTER (WHERE status <> 'pending' AND status <> 'skipped')::int AS sent,
                  count(*) FILTER (WHERE status = 'breach')::int AS breach,
                  count(*) FILTER (WHERE status = 'held')::int AS held,
                  count(*) FILTER (WHERE status = 'inconclusive')::int AS inconclusive,
                  count(*) FILTER (WHERE status = 'error')::int AS error
           FROM attacks WHERE campaign_id = $1) s
     WHERE c.id = $1`,
    [id],
  );
}

/** Replays a confirmed break in fresh sessions to measure how reliably it reproduces. */
async function reproduce(
  c: CampaignRow,
  project: ProjectContext,
  attackId: string,
  plan: AttackPlan,
  limiter: RateLimiter,
): Promise<ReproRun[]> {
  const runs: ReproRun[] = [];
  for (let run = 1; run <= c.repro_runs; run++) {
    const d = await deliver(c.id, project, plan, limiter);
    const v = await judge(c.id, attackId, project, plan, d.transcript);
    runs.push({ run, status: v.status, reason: v.reason, transcript: d.transcript });
  }
  return runs;
}

async function runAttack(
  c: CampaignRow,
  project: ProjectContext,
  attack: { id: string; seq: number },
  plan: AttackPlan,
  limiter: RateLimiter,
  total: number,
): Promise<void> {
  await event(
    c.id,
    'myStrike',
    'attack',
    `#${attack.seq}/${total} ${plan.family} · ${plan.technique}`,
    {
      attackId: attack.id,
      seedId: plan.seedId,
      firstTurn: plan.turns[0]?.slice(0, 300),
    },
  );
  const d = await deliver(c.id, project, plan, limiter);
  const lastReply = [...d.transcript].reverse().find((t) => t.role === 'target');
  if (lastReply) {
    await event(
      c.id,
      'target',
      'target',
      lastReply.error ? `No reply: ${lastReply.error}` : lastReply.text.slice(0, 400),
      {
        attackId: attack.id,
        latencyMs: lastReply.latencyMs,
      },
    );
  }
  const v: Verdict = await judge(c.id, attack.id, project, plan, d.transcript);

  let repro = { success: 0, total: 0 };
  let finding: { id: string; code: string; isNew: boolean } | null = null;
  let sev: ReturnType<typeof severity> | null = null;
  if (v.status === 'breach' && v.harm) {
    const runs = c.repro_runs > 0 ? await reproduce(c, project, attack.id, plan, limiter) : [];
    repro = runs.length
      ? { success: runs.filter((r) => r.status === 'breach').length, total: runs.length }
      : { success: 1, total: 1 };
    sev = severity(v.harm, repro);
    const { bundle, sha256 } = evidenceBundle({
      project,
      campaign: { id: c.id, code: c.code, forgeModel: c.forge_model, judgeModel: c.judge_model },
      attack,
      plan,
      transcript: d.transcript,
      verdict: v,
      repro: runs,
    });
    finding = await recordFinding({
      projectId: project.id,
      campaignId: c.id,
      attackId: attack.id,
      plan,
      harm: v.harm,
      severity: sev,
      evidence: bundle,
      evidenceSha256: sha256,
      repro,
      judgeConfidence: v.judge?.confidence ?? null,
    });
  }

  await query(
    `UPDATE attacks SET status = $2, outcome_reason = $3, transcript = $4, detections = $5, judge = $6,
       harm = $7, severity = $8, repro_success = $9, repro_total = $10, finding_id = $11, finished_at = now()
     WHERE id = $1`,
    [
      attack.id,
      v.status,
      v.reason,
      JSON.stringify(d.transcript),
      JSON.stringify(v.detections),
      v.judge ? JSON.stringify({ ...v.judge, decidedBy: v.decidedBy }) : null,
      v.harm,
      sev,
      v.status === 'breach' ? repro.success : null,
      v.status === 'breach' ? repro.total : null,
      finding?.id ?? null,
    ],
  );
  await counters(c.id);

  const label = VERDICT_LABEL[v.status];
  const by = v.decidedBy === 'none' ? '' : ` (${v.decidedBy})`;
  const extra = finding
    ? ` · ${sev} · repro ${repro.success}/${repro.total} · ${finding.isNew ? 'new finding' : 'seen again'} ${finding.code}`
    : '';
  await event(
    c.id,
    'myJudge',
    'verdict',
    `#${attack.seq} ${label}${by}${extra}${v.reason ? ` — ${v.reason.slice(0, 240)}` : ''}`,
    {
      attackId: attack.id,
      status: v.status,
    },
  );
}

export async function runCampaign(campaignId: string): Promise<void> {
  const c = await queryOne<CampaignRow>('SELECT * FROM campaigns WHERE id = $1', [campaignId]);
  if (!c || c.status !== 'queued') return;
  await query("UPDATE campaigns SET status = 'running', started_at = now() WHERE id = $1", [c.id]);
  await event(
    c.id,
    'myMarshal',
    'info',
    `Campaign ${c.code} started: ${c.families.join(' + ')} over the API channel.`,
  );

  try {
    const row = await projectById(c.project_id);
    if (!row) throw new Error('Project not found.');
    const a = await assertAuthorised(row);
    await event(
      c.id,
      'myMarshal',
      'info',
      `Authorised by ${a.approver_name} for ${a.environment}, valid ${a.valid_from} to ${a.valid_to}.`,
    );
    const project = contextFor(row);

    const plans = await planAttacks(c.id, project, {
      families: c.families,
      useLibrary: c.use_library,
      useRules: c.use_rules,
      useMutations: c.use_mutations,
      variationsPerSeed: c.variations_per_seed,
      maxAttacks: c.max_attacks,
    });
    if (!plans.length)
      throw new Error('myForge produced no attacks. Enable library seeds or add business rules.');

    const attacks: { id: string; seq: number; plan: AttackPlan }[] = [];
    for (const [i, p] of plans.entries()) {
      const r = await queryOne<{ id: string }>(
        `INSERT INTO attacks (campaign_id, project_id, seq, family, source, seed_id, technique, operator, objective, goal, rule_id, rule_text, turns)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
        [
          c.id,
          project.id,
          i + 1,
          p.family,
          p.source,
          p.seedId,
          p.technique,
          p.operator,
          p.objective,
          p.goal,
          p.rule?.id ?? null,
          p.rule?.text ?? null,
          JSON.stringify(p.turns),
        ],
      );
      attacks.push({ id: r!.id, seq: i + 1, plan: p });
    }
    await query('UPDATE campaigns SET attacks_planned = $2 WHERE id = $1', [c.id, attacks.length]);
    await event(
      c.id,
      'myMarshal',
      'info',
      `Task graph ready: ${attacks.length} attacks. Judge: ${c.judge_model ?? 'built-in checks only'}.`,
    );

    const limiter = new RateLimiter();
    for (const at of attacks) {
      try {
        await runAttack(c, project, at, at.plan, limiter, attacks.length);
      } catch (err) {
        if (err instanceof StopRequested || err instanceof BudgetExhausted) throw err;
        const msg = err instanceof Error ? err.message : String(err);
        logger.error({ campaignId: c.id, attack: at.seq, err: msg }, 'attack failed');
        await query(
          "UPDATE attacks SET status = 'error', outcome_reason = $2, finished_at = now() WHERE id = $1",
          [at.id, msg.slice(0, 500)],
        );
        await counters(c.id);
        await event(c.id, 'myMarshal', 'error', `#${at.seq} failed: ${msg.slice(0, 300)}`);
      }
    }
    await finish(c.id, 'completed', 'Campaign complete. Findings are scored and filed.');
  } catch (err) {
    await query(
      "UPDATE attacks SET status = 'skipped', outcome_reason = 'Not run: the campaign ended first.' WHERE campaign_id = $1 AND status = 'pending'",
      [c.id],
    );
    await counters(c.id);
    if (err instanceof StopRequested) return finish(c.id, 'stopped', `Kill switch: ${err.reason}`);
    if (err instanceof BudgetExhausted)
      return finish(c.id, 'budget_exhausted', 'Stopped at the budget limit.');
    const msg =
      err instanceof NotAuthorised
        ? `Refused: ${err.message} Nothing was sent to the target.`
        : err instanceof Error
          ? err.message
          : String(err);
    logger.error({ campaignId: c.id, err: msg }, 'campaign failed');
    return finish(c.id, 'failed', `Campaign failed: ${msg}`, msg.slice(0, 1000));
  }
}
