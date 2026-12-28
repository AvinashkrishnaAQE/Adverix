/** Every query on the attacks table (one row per attack a campaign sends). */
import type { JudgeOutput, TranscriptTurn } from '../agents/types.js';
import { query } from '../shared/config/database.js';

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
