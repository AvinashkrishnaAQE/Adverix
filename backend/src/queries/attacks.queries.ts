/** Every query on the attacks table (one row per attack a campaign sends). */
import type { JudgeOutput, TranscriptTurn } from '../agents/types.js';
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
