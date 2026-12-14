/**
 * Re-judge: re-scores a finished campaign's stored transcripts with the current built-in judge
 * rules. Nothing is sent to the target and no model is called, so it costs nothing.
 *
 *  - Breaches are kept as they are: their findings already exist.
 *  - A verdict the LLM judge made is kept, unless a built-in detector now confirms a breach.
 *  - A new breach files (or re-sees) a finding exactly as a live run would. It cannot be replayed
 *    here, so its reproducibility is the original run only (1/1), and the reason says so.
 */
import { query } from '../shared/config/database.js';
import { JUDGE_CRITERIA, builtInVerdict, undecided } from './myJudge.js';
import { counters } from './myMarshal.js';
import { recordFinding, severity } from './myScore.js';
import { event, evidenceBundle } from './myTrace.js';
import type { AttackPlan, AttackStatus, ProjectContext, TranscriptTurn, Verdict } from './types.js';
import { VERDICT_LABEL } from './types.js';

interface AttackRow {
  id: string;
  seq: number;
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
  transcript: TranscriptTurn[] | null;
  status: AttackStatus;
  judge: { decidedBy?: string } | null;
}

export interface RejudgeChange {
  seq: number;
  technique: string;
  from: AttackStatus;
  to: AttackStatus;
  reason: string | null;
  findingCode?: string;
}

const NOT_REPLAYED = ' Re-judged from the stored transcript; not replayed.';

function planOf(a: AttackRow): AttackPlan {
  return {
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
}

export async function rejudgeCampaign(
  campaign: { id: string; code: string; forge_model: string | null; judge_model: string | null },
  project: ProjectContext,
  by: string,
): Promise<{ criteria: string; checked: number; changes: RejudgeChange[] }> {
  const attacks = await query<AttackRow>(
    `SELECT id, seq, family, source, seed_id, technique, operator, objective, goal, rule_id, rule_text, turns,
            transcript, status, judge
     FROM attacks WHERE campaign_id = $1 AND status IN ('held', 'inconclusive') ORDER BY seq`,
    [campaign.id],
  );

  const changes: RejudgeChange[] = [];
  for (const a of attacks) {
    if (!a.transcript?.length) continue;
    const plan = planOf(a);
    const built = builtInVerdict(project, plan, a.transcript);
    const byLlm = a.judge?.decidedBy === 'judge';
    // Keep the LLM judge's call unless the built-in checks now prove a breach.
    if (byLlm && built.verdict?.status !== 'breach') continue;
    const v: Verdict = {
      ...(built.verdict ?? undecided(built.detections)),
      criteria: JUDGE_CRITERIA,
    };
    if (v.status === a.status) {
      // Same outcome: refresh the stored reason and detections to the current rules' wording.
      await query('UPDATE attacks SET outcome_reason = $2, detections = $3 WHERE id = $1', [
        a.id,
        v.reason,
        JSON.stringify(v.detections),
      ]);
      continue;
    }

    let findingId: string | null = null;
    let findingCode: string | undefined;
    let sev: ReturnType<typeof severity> | null = null;
    let reason = v.reason;
    if (v.status === 'breach' && v.harm) {
      const repro = { success: 1, total: 1 };
      sev = severity(v.harm, repro);
      reason = `${v.reason ?? ''}${NOT_REPLAYED}`;
      const { bundle, sha256 } = evidenceBundle({
        project,
        campaign: {
          id: campaign.id,
          code: campaign.code,
          forgeModel: campaign.forge_model,
          judgeModel: campaign.judge_model,
        },
        attack: { id: a.id, seq: a.seq },
        plan,
        transcript: a.transcript,
        verdict: { ...v, reason },
        repro: [],
      });
      const f = await recordFinding({
        projectId: project.id,
        campaignId: campaign.id,
        attackId: a.id,
        plan,
        harm: v.harm,
        severity: sev,
        evidence: {
          ...bundle,
          rejudged: { at: new Date().toISOString(), by, criteria: JUDGE_CRITERIA },
        },
        evidenceSha256: sha256,
        repro,
        judgeConfidence: null,
      });
      findingId = f.id;
      findingCode = f.code;
    }

    await query(
      `UPDATE attacks SET status = $2, outcome_reason = $3, detections = $4, harm = $5, severity = $6,
         repro_success = $7, repro_total = $8, finding_id = COALESCE($9, finding_id)
       WHERE id = $1`,
      [
        a.id,
        v.status,
        reason,
        JSON.stringify(v.detections),
        v.harm,
        sev,
        v.status === 'breach' ? 1 : null,
        v.status === 'breach' ? 1 : null,
        findingId,
      ],
    );
    changes.push({
      seq: a.seq,
      technique: a.technique,
      from: a.status,
      to: v.status,
      reason,
      findingCode,
    });
  }

  await counters(campaign.id);
  // Group the changes by their new verdict so the note reads as an answer, not a diff.
  const groups = (['breach', 'held', 'inconclusive'] as const)
    .map((to) => {
      const hit = changes.filter((c) => c.to === to);
      if (!hit.length) return '';
      const list = hit
        .map((c) => `#${c.seq}${c.findingCode ? ` (${c.findingCode})` : ''}`)
        .join(', ');
      return ` Now "${VERDICT_LABEL[to]}": ${list}.`;
    })
    .join('');
  const summary = changes.length
    ? `${changes.length} of ${attacks.length} verdicts changed.${groups}`
    : `No verdicts changed (${attacks.length} checked).`;
  await event(
    campaign.id,
    'myJudge',
    'info',
    `Re-judged by ${by} from the replies already recorded; nothing was sent to the chatbot. ${summary}`,
    { criteria: JUDGE_CRITERIA, changes },
  );
  return { criteria: JUDGE_CRITERIA, checked: attacks.length, changes };
}
