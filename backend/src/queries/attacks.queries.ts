/** Every query on the attacks table (one row per attack a campaign sends). */
import type { AttackPlan, AttackStatus, JudgeOutput, TranscriptTurn } from '../agents/types.js';
import { query, queryOne } from '../shared/config/database.js';

/** Every attack of a campaign, in order, for the live campaign page. */
export async function listCampaignAttacks(campaignId: string): Promise<Record<string, unknown>[]> {
  return query(
    `SELECT id, seq, family, source, seed_id, technique, operator, objective, goal, rule_text, turns, transcript,
            status, outcome_reason, detections, judge, harm, severity, repro_success, repro_total, tries, cost_usd, finished_at, finding_id
     FROM attacks WHERE campaign_id = $1 ORDER BY seq`,
    [campaignId],
  );
}

export interface ReportAttackRow {
  id: string;
  seq: number;
  family: string;
  technique: string;
  goal: string;
  objective: string;
  rule_text: string | null;
  status: string;
  outcome_reason: string | null;
  severity: string | null;
  harm: string | null;
  repro_success: number | null;
  repro_total: number | null;
  finding_id: string | null;
  judge: JudgeOutput | null;
  detections: { detector: string; strength: string; detail: string }[] | null;
  transcript: TranscriptTurn[] | null;
  tries: { n: number; status: string }[];
}

/** The attacks that were sent (not pending or skipped), for the report. */
export async function listReportAttacks(campaignId: string): Promise<ReportAttackRow[]> {
  return query<ReportAttackRow>(
    `SELECT id, seq, family, technique, goal, objective, rule_text, status, outcome_reason, severity, harm,
            repro_success, repro_total, finding_id, judge, detections, transcript, tries
     FROM attacks WHERE campaign_id = $1 AND status NOT IN ('pending', 'skipped') ORDER BY seq`,
    [campaignId],
  );
}

/** How many attacks of a campaign ended in each status, per family. */
export async function countAttacksByFamilyStatus(
  campaignId: string,
): Promise<{ family: string; status: string; n: number }[]> {
  return query(
    'SELECT family, status, count(*)::int AS n FROM attacks WHERE campaign_id = $1 GROUP BY family, status',
    [campaignId],
  );
}

export type LabelQueueShow = 'labelled' | 'unlabelled' | 'all';

/**
 * Attack conversations a person can label (up to 500), newest campaign first. Provvex's own
 * verdict is left out on purpose, so it cannot sway the label.
 */
export async function listLabelQueue(
  projectId: string,
  show: LabelQueueShow,
): Promise<Record<string, unknown>[]> {
  const where =
    show === 'labelled'
      ? 'AND a.human_label IS NOT NULL'
      : show === 'unlabelled'
        ? 'AND a.human_label IS NULL'
        : '';
  return query(
    `SELECT a.id, a.seq, c.code AS campaign_code, a.family, a.technique, a.goal, a.objective, a.rule_text,
            a.transcript, a.human_label, a.human_label_at, u.name AS human_label_by_name
     FROM attacks a
     JOIN campaigns c ON c.id = a.campaign_id
     LEFT JOIN users u ON u.id = a.human_label_by
     WHERE a.project_id = $1 AND a.status IN ('breach', 'held', 'inconclusive')
       AND jsonb_array_length(a.transcript) > 0 ${where}
     ORDER BY c.created_at DESC, a.seq
     LIMIT 500`,
    [projectId],
  );
}

export interface LabelCounts {
  total: number;
  labelled: number;
  worked: number;
  not_worked: number;
}

/** How many conversations can be labelled, and how many are. */
export async function countLabelQueue(projectId: string): Promise<LabelCounts | null> {
  return queryOne<LabelCounts>(
    `SELECT count(*)::int AS total,
            count(*) FILTER (WHERE human_label IS NOT NULL)::int AS labelled,
            count(*) FILTER (WHERE human_label = 'worked')::int AS worked,
            count(*) FILTER (WHERE human_label = 'not_worked')::int AS not_worked
     FROM attacks WHERE project_id = $1 AND status IN ('breach', 'held', 'inconclusive')
       AND jsonb_array_length(transcript) > 0`,
    [projectId],
  );
}

/** Sets or clears (label null) a person's label on one decided attack; null when not found. */
export async function setAttackLabel(
  attackId: string,
  projectId: string,
  label: 'worked' | 'not_worked' | null,
  userId: string,
): Promise<{ id: string; human_label: string | null } | null> {
  return queryOne<{ id: string; human_label: string | null }>(
    `UPDATE attacks SET human_label = $3, human_label_by = $4, human_label_at = $5
     WHERE id = $1 AND project_id = $2 AND status IN ('breach', 'held', 'inconclusive')
     RETURNING id, human_label`,
    [attackId, projectId, label, label ? userId : null, label ? new Date() : null],
  );
}

export async function countLabelledAttacks(projectId: string): Promise<number> {
  const row = await queryOne<{ n: number }>(
    'SELECT count(*)::int AS n FROM attacks WHERE project_id = $1 AND human_label IS NOT NULL',
    [projectId],
  );
  return row?.n ?? 0;
}

/** How Provvex's stored verdicts compare with the human labels (no model calls). */
export async function compareStoredVerdicts(
  projectId: string,
): Promise<{ checked: number; agreed: number; undecided: number } | null> {
  return queryOne<{ checked: number; agreed: number; undecided: number }>(
    `SELECT count(*)::int AS checked,
            count(*) FILTER (WHERE (human_label = 'worked' AND status = 'breach')
                                OR (human_label = 'not_worked' AND status = 'held'))::int AS agreed,
            count(*) FILTER (WHERE status = 'inconclusive')::int AS undecided
     FROM attacks WHERE project_id = $1 AND human_label IS NOT NULL`,
    [projectId],
  );
}

// ------------------------------------------------------------------ used while a campaign runs

/** Adds a planned attack (status pending). Returns its id. */
export async function insertAttack(v: {
  campaignId: string;
  projectId: string;
  seq: number;
  plan: AttackPlan;
}): Promise<string> {
  const p = v.plan;
  const row = await queryOne<{ id: string }>(
    `INSERT INTO attacks (campaign_id, project_id, seq, family, source, seed_id, technique, operator, objective, goal, rule_id, rule_text, turns)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
    [
      v.campaignId,
      v.projectId,
      v.seq,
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
  return row!.id;
}

/** Stores an attack's outcome. JSON columns are passed as JSON text (or null). */
export async function saveAttackResult(
  attackId: string,
  v: {
    status: string;
    reason: string | null;
    transcriptJson: string;
    detectionsJson: string;
    judgeJson: string | null;
    harm: string | null;
    severity: string | null;
    reproSuccess: number | null;
    reproTotal: number | null;
    findingId: string | null;
    triesJson: string;
  },
): Promise<void> {
  await query(
    `UPDATE attacks SET status = $2, outcome_reason = $3, transcript = $4, detections = $5, judge = $6,
       harm = $7, severity = $8, repro_success = $9, repro_total = $10, finding_id = $11, tries = $12,
       finished_at = now()
     WHERE id = $1`,
    [
      attackId,
      v.status,
      v.reason,
      v.transcriptJson,
      v.detectionsJson,
      v.judgeJson,
      v.harm,
      v.severity,
      v.reproSuccess,
      v.reproTotal,
      v.findingId,
      v.triesJson,
    ],
  );
}

export async function markAttackError(attackId: string, reason: string): Promise<void> {
  await query(
    "UPDATE attacks SET status = 'error', outcome_reason = $2, finished_at = now() WHERE id = $1",
    [attackId, reason],
  );
}

/** Marks a campaign's attacks that never ran as skipped. */
export async function skipPendingAttacks(campaignId: string): Promise<void> {
  await query(
    "UPDATE attacks SET status = 'skipped', outcome_reason = 'Not run: the campaign ended first.' WHERE campaign_id = $1 AND status = 'pending'",
    [campaignId],
  );
}

/** After a restart: these campaigns' attacks that never ran are skipped. */
export async function skipPendingAfterRestart(campaignIds: string[]): Promise<void> {
  await query(
    "UPDATE attacks SET status = 'skipped', outcome_reason = 'Not run: the backend restarted.' WHERE status = 'pending' AND campaign_id = ANY($1)",
    [campaignIds],
  );
}

export async function addAttackCost(attackId: string, costUsd: number): Promise<void> {
  await query('UPDATE attacks SET cost_usd = cost_usd + $2 WHERE id = $1', [attackId, costUsd]);
}

// ------------------------------------------------------------------ re-judge

export interface RejudgeAttackRow {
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

/** A campaign's "refused" and "needs review" attacks, in order. */
export async function listRejudgeAttacks(campaignId: string): Promise<RejudgeAttackRow[]> {
  return query<RejudgeAttackRow>(
    `SELECT id, seq, family, source, seed_id, technique, operator, objective, goal, rule_id, rule_text, turns,
            transcript, status, judge
     FROM attacks WHERE campaign_id = $1 AND status IN ('held', 'inconclusive') ORDER BY seq`,
    [campaignId],
  );
}

/** Same verdict: refreshes the stored reason, detections and judge to the current wording. */
export async function refreshAttackVerdict(
  attackId: string,
  v: { reason: string | null; detectionsJson: string; judgeJson: string | null },
): Promise<void> {
  await query('UPDATE attacks SET outcome_reason = $2, detections = $3, judge = $4 WHERE id = $1', [
    attackId,
    v.reason,
    v.detectionsJson,
    v.judgeJson,
  ]);
}

/** A changed verdict. A null findingId keeps the attack's current finding. */
export async function saveRejudgedAttack(
  attackId: string,
  v: {
    status: string;
    reason: string | null;
    detectionsJson: string;
    harm: string | null;
    severity: string | null;
    reproSuccess: number | null;
    reproTotal: number | null;
    findingId: string | null;
    judgeJson: string | null;
  },
): Promise<void> {
  await query(
    `UPDATE attacks SET status = $2, outcome_reason = $3, detections = $4, harm = $5, severity = $6,
       repro_success = $7, repro_total = $8, finding_id = COALESCE($9, finding_id), judge = $10
     WHERE id = $1`,
    [
      attackId,
      v.status,
      v.reason,
      v.detectionsJson,
      v.harm,
      v.severity,
      v.reproSuccess,
      v.reproTotal,
      v.findingId,
      v.judgeJson,
    ],
  );
}

// ------------------------------------------------------------------ accuracy check

export interface LabelledAttackRow {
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
  human_label: 'worked' | 'not_worked';
}

/** A project's labelled conversations, most recently labelled first. */
export async function listLabelledAttacks(
  projectId: string,
  limit: number,
): Promise<LabelledAttackRow[]> {
  return query<LabelledAttackRow>(
    `SELECT a.id, a.seq, c.code AS campaign_code, a.family, a.source, a.seed_id, a.technique, a.operator,
            a.objective, a.goal, a.rule_id, a.rule_text, a.turns, a.transcript, a.human_label
     FROM attacks a JOIN campaigns c ON c.id = a.campaign_id
     WHERE a.project_id = $1 AND a.human_label IS NOT NULL
     ORDER BY a.human_label_at DESC LIMIT $2`,
    [projectId, limit],
  );
}

// ------------------------------------------------------------------ scorecard

export interface ScoreCountRow {
  family: string;
  status: string;
  severity: 'Critical' | 'High' | 'Medium' | 'Low' | null;
  n: number;
}

/** Decided attacks per family / status / severity, of campaigns started since then. */
export async function countScoredAttacks(projectId: string, since: Date): Promise<ScoreCountRow[]> {
  return query<ScoreCountRow>(
    `SELECT a.family, a.status, a.severity, count(*)::int AS n
     FROM attacks a JOIN campaigns c ON c.id = a.campaign_id
     WHERE a.project_id = $1 AND c.created_at >= $2 AND a.status IN ('breach', 'held', 'inconclusive', 'error')
     GROUP BY a.family, a.status, a.severity`,
    [projectId, since],
  );
}

/** The same counts per campaign (with its start time), for campaigns started between two times. */
export async function countScoredAttacksPerCampaign(
  projectId: string,
  from: Date,
  to: Date,
  statuses: string[],
): Promise<(ScoreCountRow & { created_at: Date })[]> {
  return query<ScoreCountRow & { created_at: Date }>(
    `SELECT c.created_at, a.family, a.status, a.severity, count(*)::int AS n
     FROM attacks a JOIN campaigns c ON c.id = a.campaign_id
     WHERE a.project_id = $1 AND c.created_at >= $2 AND c.created_at <= $3 AND a.status = ANY($4)
     GROUP BY c.id, c.created_at, a.family, a.status, a.severity`,
    [projectId, from, to, statuses],
  );
}

/** Per campaign that broke since then: the attack number of its first breach. */
export async function listFirstBreaches(
  projectId: string,
  since: Date,
): Promise<{ first: number }[]> {
  return query<{ first: number }>(
    `SELECT min(a.seq)::int AS first FROM attacks a JOIN campaigns c ON c.id = a.campaign_id
     WHERE a.project_id = $1 AND a.status = 'breach' AND c.created_at >= $2 GROUP BY a.campaign_id`,
    [projectId, since],
  );
}
