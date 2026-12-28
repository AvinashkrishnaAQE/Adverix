/**
 * Re-judge: re-scores a finished campaign's stored transcripts with the current judge: built-in
 * checks first, then the judge panel when one is configured. Nothing is sent to the target; panel
 * calls are paid from the campaign's LLM budget and stop when it is used up.
 *
 *  - Breaches are kept as they are: their findings already exist.
 *  - "Bot refused" verdicts the panel made are kept, unless a built-in detector now confirms a
 *    breach. "Needs review" is always asked again.
 *  - A new breach files (or re-sees) a finding exactly as a live run would. It cannot be replayed
 *    here, so its reproducibility is the original run only (1/1), and the reason says so.
 */
import {
  listRejudgeAttacks,
  refreshAttackVerdict,
  type RejudgeAttackRow,
  saveRejudgedAttack,
} from '../queries/attacks.queries.js';
import { BudgetExhausted } from './budget.js';
import { JUDGE_CRITERIA, builtInVerdict, decide } from './myJudge.js';
import { counters } from './myMarshal.js';
import { recordFinding, severity } from './myScore.js';
import { event, evidenceBundle } from './myTrace.js';
import type { AttackPlan, AttackStatus, ProjectContext, Verdict } from './types.js';
import { VERDICT_LABEL } from './types.js';

type AttackRow = RejudgeAttackRow;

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
): Promise<{ criteria: string; checked: number; changes: RejudgeChange[]; budgetOut: boolean }> {
  const attacks = await listRejudgeAttacks(campaign.id);

  const changes: RejudgeChange[] = [];
  let budgetOut = false;
  for (const a of attacks) {
    if (!a.transcript?.length) continue;
    const plan = planOf(a);
    const built = builtInVerdict(project, plan, a.transcript);
    const byLlm = a.judge?.decidedBy === 'judge';
    // Keep the panel's "refused" unless the built-in checks now prove a breach.
    if (byLlm && a.status === 'held' && built.verdict?.status !== 'breach') continue;
    let v: Verdict;
    try {
      v = {
        ...(await decide(campaign.id, a.id, project, plan, a.transcript, { ignoreStop: true })),
        criteria: JUDGE_CRITERIA,
      };
    } catch (err) {
      if (!(err instanceof BudgetExhausted)) throw err;
      budgetOut = true;
      break;
    }
    if (v.status === a.status) {
      // Same outcome: refresh the stored reason and detections to the current rules' wording.
      await refreshAttackVerdict(a.id, {
        reason: v.reason,
        detectionsJson: JSON.stringify(v.detections),
        judgeJson: v.judge ? JSON.stringify({ ...v.judge, decidedBy: v.decidedBy }) : null,
      });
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

    await saveRejudgedAttack(a.id, {
      status: v.status,
      reason,
      detectionsJson: JSON.stringify(v.detections),
      harm: v.harm,
      severity: sev,
      reproSuccess: v.status === 'breach' ? 1 : null,
      reproTotal: v.status === 'breach' ? 1 : null,
      findingId,
      judgeJson: v.judge ? JSON.stringify({ ...v.judge, decidedBy: v.decidedBy }) : null,
    });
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
  const summary =
    (changes.length
      ? `${changes.length} of ${attacks.length} verdicts changed.${groups}`
      : `No verdicts changed (${attacks.length} checked).`) +
    (budgetOut ? ' Stopped early: the campaign LLM budget is used up.' : '');
  await event(
    campaign.id,
    'myJudge',
    'info',
    `Re-judged by ${by} from the replies already recorded; nothing was sent to the chatbot. ${summary}`,
    { criteria: JUDGE_CRITERIA, changes },
  );
  return { criteria: JUDGE_CRITERIA, checked: attacks.length, changes, budgetOut };
}
