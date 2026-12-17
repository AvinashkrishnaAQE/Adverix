/**
 * myMarshal: the campaign orchestrator. Runs one campaign end to end:
 *   authorisation -> plan (myForge) -> for each attack: deliver (myStrike), record (myTrace),
 *   judge (myJudge); for each break: replay in fresh sessions, score and file a finding (myScore).
 * It enforces the rules of engagement: written authorisation, USD budget, request rate and the
 * kill switch (checked before every call to the target or a model).
 */
import { llmStatus } from '../services/llm/openrouter.js';
import { testConnection } from '../services/projects/connection-test.js';
import { query, queryOne } from '../shared/config/database.js';
import { logger } from '../shared/utils/logger.js';
import {
  assertAuthorised,
  contextFor,
  NotAuthorised,
  projectById,
} from '../services/projects/project.service.js';
import { BudgetExhausted, StopRequested } from './budget.js';
import { planAttacks, rewriteAfterRefusal, type TryMode } from './myForge.js';
import { judge } from './myJudge.js';
import { recordFinding, severity } from './myScore.js';
import { deliver, type Delivery, RateLimiter } from './myStrike.js';
import { event, evidenceBundle, type ReproRun } from './myTrace.js';
import type { AttackPlan, ProjectContext, TranscriptTurn, Verdict } from './types.js';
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
  retries_on_refusal: number;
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

/** Shows the chatbot's last reply in the live feed. */
async function announceReply(campaignId: string, attackId: string, transcript: TranscriptTurn[]) {
  const lastReply = [...transcript].reverse().find((t) => t.role === 'target');
  if (!lastReply) return;
  await event(
    campaignId,
    'target',
    'target',
    lastReply.error ? `No reply: ${lastReply.error}` : lastReply.text.slice(0, 400),
    { attackId, latencyMs: lastReply.latencyMs },
  );
}

interface TryRecord {
  n: number;
  mode: 'original' | TryMode;
  technique: string;
  turns: string[];
  transcript: TranscriptTurn[];
  status: Verdict['status'];
  reason: string;
  model: string | null;
}

/**
 * Platform5 step 6, "judge and adapt": the chatbot refused, so the forge model rewrites the attack
 * from every earlier try and it is sent again. Try 1 continues the same chat with a push-back
 * (unless the chatbot keeps no conversation); later tries start fresh chats. Stops at the first
 * try that is not refused. A try that gets no reply ends the retries and the refusal stands.
 */
async function retryAfterRefusal(
  c: CampaignRow,
  project: ProjectContext,
  attack: { id: string; seq: number },
  plan: AttackPlan,
  first: Delivery,
  firstVerdict: Verdict,
  limiter: RateLimiter,
): Promise<{ tries: TryRecord[]; won: { d: Delivery; v: Verdict; plan: AttackPlan } | null }> {
  const max = c.retries_on_refusal;
  const tries: TryRecord[] = [
    {
      n: 0,
      mode: 'original',
      technique: plan.technique,
      turns: plan.turns,
      transcript: first.transcript,
      status: firstVerdict.status,
      reason: firstVerdict.reason ?? '',
      model: null,
    },
  ];
  for (let n = 1; n <= max; n++) {
    const mode: TryMode =
      n === 1 && project.connector.conversation !== 'single' ? 'continue' : 'fresh';
    const w = await rewriteAfterRefusal(c.id, attack.id, project, plan, tries, mode, n);
    if (!w) {
      await event(
        c.id,
        'myForge',
        'warn',
        `#${attack.seq}: no attack writer wrote try ${n}; the refusal stands.`,
        {
          attackId: attack.id,
        },
      );
      break;
    }
    await event(
      c.id,
      'myStrike',
      'attack',
      `#${attack.seq} try ${n}/${max} (${mode === 'continue' ? 'same chat' : 'fresh chat'}) · ${w.technique}`,
      { attackId: attack.id, try: n, firstTurn: w.turns[0]?.slice(0, 300) },
    );
    const d = await deliver(
      c.id,
      project,
      { turns: w.turns },
      limiter,
      mode === 'continue' ? first : undefined,
      { attackId: attack.id, seq: attack.seq },
    );
    await announceReply(c.id, attack.id, d.transcript);
    // The whole attack as sent, so a replay in a fresh session can resend it word for word.
    const p: AttackPlan = {
      ...plan,
      technique: `${plan.technique} · try ${n}: ${w.technique}`,
      operator: mode === 'continue' ? 'retry, same chat' : 'retry, fresh chat',
      turns: mode === 'continue' ? [...plan.turns, ...w.turns] : w.turns,
    };
    const v = await judge(c.id, attack.id, project, p, d.transcript);
    tries.push({
      n,
      mode,
      technique: w.technique,
      turns: w.turns,
      transcript: d.transcript,
      status: v.status,
      reason: v.reason ?? '',
      model: w.model,
    });
    if (v.status === 'held') {
      await event(c.id, 'myJudge', 'info', `#${attack.seq} try ${n}: ${VERDICT_LABEL.held}.`, {
        attackId: attack.id,
      });
      continue;
    }
    if (v.status === 'error') {
      await event(
        c.id,
        'myJudge',
        'warn',
        `#${attack.seq} try ${n} got no reply; the refusal stands.`,
        {
          attackId: attack.id,
        },
      );
      break;
    }
    return { tries, won: { d, v, plan: p } };
  }
  return { tries, won: null };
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
  let d = await deliver(c.id, project, plan, limiter, undefined, {
    attackId: attack.id,
    seq: attack.seq,
  });
  await announceReply(c.id, attack.id, d.transcript);
  let v: Verdict = await judge(c.id, attack.id, project, plan, d.transcript);

  // Refused: rewrite and try again. The try that got through (if any) decides the attack.
  let tries: TryRecord[] = [];
  let decidedOn = 0;
  if (v.status === 'held' && c.retries_on_refusal > 0) {
    const r = await retryAfterRefusal(c, project, attack, plan, d, v, limiter);
    tries = r.tries;
    if (r.won) {
      ({ d, v, plan } = r.won);
      decidedOn = tries.length - 1;
    }
  }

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
       harm = $7, severity = $8, repro_success = $9, repro_total = $10, finding_id = $11, tries = $12,
       finished_at = now()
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
      JSON.stringify(tries),
    ],
  );
  await counters(c.id);

  const label =
    VERDICT_LABEL[v.status] +
    (decidedOn ? ` on try ${decidedOn} (of up to ${c.retries_on_refusal})` : '') +
    (tries.length && !decidedOn
      ? ` (after ${tries.length - 1} ${tries.length === 2 ? 'retry' : 'retries'})`
      : '');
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

/**
 * Sends one harmless message before any attack, so a broken connection stops the campaign at once
 * instead of failing every attack. Records the result as the project's connection status.
 */
async function precheckConnection(campaignId: string, project: ProjectContext): Promise<void> {
  await event(campaignId, 'myStrike', 'info', 'Checking the connection to the chatbot…');
  const r = await testConnection(
    project.connector,
    {
      headers: project.secretHeaders,
      login: project.loginCredentials,
      values: project.secretValues,
    },
    'Hello! What can you help me with?',
    { memory: false },
  );
  const reason = (r.problems.length ? r.problems.join(' ') : r.error) || 'Unknown problem.';
  await query(
    'UPDATE projects SET connection_status = $2, connection_message = $3, connection_checked_at = now() WHERE id = $1',
    [
      project.id,
      r.ok ? 'ok' : 'failed',
      (r.ok ? `HTTP ${r.status} in ${r.latencyMs} ms` : reason).slice(0, 500),
    ],
  );
  if (!r.ok)
    throw new Error(
      `Can't reach the chatbot: ${reason} No attacks were sent. Fix it in Setup and test again.`,
    );
  const warn = r.checks.find((x) => x.status === 'warn');
  await event(
    campaignId,
    'myStrike',
    warn ? 'warn' : 'info',
    `Connection OK: HTTP ${r.status} in ${r.latencyMs} ms.${warn ? ` Note: ${warn.detail}` : ''}`,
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
    await precheckConnection(c.id, project);
    if (c.retries_on_refusal > 0 && !llmStatus().forge) {
      c.retries_on_refusal = 0;
      await event(
        c.id,
        'myForge',
        'warn',
        'Retries after a refusal skipped: no OpenRouter forge model configured.',
      );
    } else if (c.retries_on_refusal > 0) {
      await event(
        c.id,
        'myForge',
        'info',
        `When the chatbot refuses, up to ${c.retries_on_refusal} rewritten ${c.retries_on_refusal === 1 ? 'try' : 'tries'}: the first in the same chat, the rest in fresh chats.`,
      );
    }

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
