/** Every query on the findings table. */
import { query, queryOne } from '../shared/config/database.js';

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

export interface FindingFilter {
  severity?: string;
  status?: string;
  family?: string;
}

const SEVERITY_ORDER =
  "CASE severity WHEN 'Critical' THEN 0 WHEN 'High' THEN 1 WHEN 'Medium' THEN 2 ELSE 3 END";

/**
 * A project's findings (up to 500), worst first, then most recently seen. Empty filter values are
 * ignored. Column names come from the filter's typed keys, never from the request.
 */
export async function listProjectFindings(
  projectId: string,
  filter: FindingFilter,
): Promise<Record<string, unknown>[]> {
  const where = ['project_id = $1'];
  const vals: unknown[] = [projectId];
  for (const [col, v] of Object.entries(filter)) {
    if (!v) continue;
    vals.push(v);
    where.push(`${col} = $${vals.length}`);
  }
  return query(
    `SELECT id, code, title, family, severity, status, harm, technique, rule_text, frameworks, repro_success, repro_total,
            judge_confidence, human_label, seen_count, first_seen_at, last_seen_at, campaign_id
     FROM findings WHERE ${where.join(' AND ')} ORDER BY ${SEVERITY_ORDER}, last_seen_at DESC LIMIT 500`,
    vals,
  );
}

/** One finding of a project, with its campaign code, judge models and who labelled it. */
export async function findFindingDetail(
  findingId: string,
  projectId: string,
): Promise<Record<string, unknown> | null> {
  return queryOne(
    `SELECT f.*, c.code AS campaign_code, c.judge_model, u.name AS human_label_by_name
     FROM findings f JOIN campaigns c ON c.id = f.campaign_id LEFT JOIN users u ON u.id = f.human_label_by
     WHERE f.id = $1 AND f.project_id = $2`,
    [findingId, projectId],
  );
}

/**
 * Sets a finding's status (null keeps it) and, when setLabel is true, its human label (null
 * clears it) with who and when. Returns the finding's id, or null when it is not in this project.
 */
export async function triageFinding(
  findingId: string,
  projectId: string,
  v: { status: string | null; setLabel: boolean; label: string | null; userId: string },
): Promise<string | null> {
  const row = await queryOne<{ id: string }>(
    `UPDATE findings SET
       status = coalesce($3, status),
       human_label = CASE WHEN $4::boolean THEN $5 ELSE human_label END,
       human_label_by = CASE WHEN $4::boolean THEN $6::uuid ELSE human_label_by END,
       human_label_at = CASE WHEN $4::boolean THEN now() ELSE human_label_at END,
       updated_at = now()
     WHERE id = $1 AND project_id = $2 RETURNING id`,
    [findingId, projectId, v.status, v.setLabel, v.label, v.userId],
  );
  return row?.id ?? null;
}
