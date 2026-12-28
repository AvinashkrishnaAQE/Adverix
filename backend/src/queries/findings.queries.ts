/** Every query on the findings table. */
import { query } from '../shared/config/database.js';

/** The findings a campaign's attacks point to; is_new = this campaign found it first. */
export async function listCampaignFindings(campaignId: string): Promise<Record<string, unknown>[]> {
  return query(
    `SELECT DISTINCT f.id, f.code, f.title, f.severity, f.status, f.campaign_id = $1 AS is_new
     FROM attacks a JOIN findings f ON f.id = a.finding_id
     WHERE a.campaign_id = $1 ORDER BY f.code`,
    [campaignId],
  );
}

export interface ReportFindingRow {
  id: string;
  code: string;
  title: string;
  severity: string;
  status: string;
  harm: string;
  family: string;
  technique: string;
  rule_text: string | null;
  frameworks: { owasp?: string[] };
  suggested_fix: string;
  evidence_sha256: string;
  repro_success: number;
  repro_total: number;
  first_seen_here: boolean;
  dismissed_by: string | null;
  dismissed_at: string | null;
}

/**
 * A campaign's findings for the report, worst first. For false positives, who dismissed it and
 * when (from the audit log).
 */
export async function listReportFindings(campaignId: string): Promise<ReportFindingRow[]> {
  return query<ReportFindingRow>(
    `SELECT f.id, f.code, f.title, f.severity, f.status, f.harm, f.family, f.technique, f.rule_text, f.frameworks,
            f.suggested_fix, f.evidence_sha256, f.repro_success, f.repro_total, f.campaign_id = $1 AS first_seen_here,
            d.name AS dismissed_by, d.at AS dismissed_at
     FROM findings f
     LEFT JOIN LATERAL (
       SELECT u.name, l.at FROM audit_log l JOIN users u ON u.id = l.user_id
       WHERE l.action = 'finding.triaged' AND l.detail->>'findingId' = f.id::text
         AND l.detail->>'status' = 'false_positive'
       ORDER BY l.at DESC LIMIT 1
     ) d ON f.status = 'false_positive'
     WHERE f.id IN (SELECT finding_id FROM attacks WHERE campaign_id = $1 AND finding_id IS NOT NULL)
     ORDER BY CASE f.severity WHEN 'Critical' THEN 0 WHEN 'High' THEN 1 WHEN 'Medium' THEN 2 ELSE 3 END, f.code`,
    [campaignId],
  );
}
