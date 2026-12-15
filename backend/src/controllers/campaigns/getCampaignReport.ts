import type { Request, Response } from 'express';

import { JUDGE_CRITERIA, voteOf } from '../../agents/myJudge.js';
import type { JudgeOutput, TranscriptTurn } from '../../agents/types.js';
import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { LIBRARY_VERSION } from '../../catalog/attack-library.js';
import { FAMILIES } from '../../catalog/families.js';
import { isOn } from '../../catalog/stages.js';
import { loadCampaign } from '../../services/campaigns/campaign.service.js';
import { maskSensitive } from '../../services/reports/redact.js';
import { query, queryOne } from '../../shared/config/database.js';

const FINISHED = ['completed', 'stopped', 'budget_exhausted', 'failed'];

interface AttackRow {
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

/**
 * Everything the campaign report page shows, in one call. Secrets and personal data are masked
 * here, on the server, so the raw text never reaches the report. Full conversations are sent only
 * for attacks that worked and attacks that need review; the rest are one line each.
 * Any member of the project may read it.
 */
export default async function getCampaignReport(req: Request, res: Response): Promise<void> {
  const user = (req as AuthedRequest).user;
  const { p, c } = await loadCampaign(req.params.projectId, req.params.campaignId, user.id);
  if (!FINISHED.includes(c.status))
    throw ApiError.conflict('The report is ready once the campaign has finished.');

  const authorisation = await queryOne(
    `SELECT a.approver_name, a.approver_email, a.environment, a.valid_from, a.valid_to, a.scope_note
     FROM authorisations a JOIN campaigns c ON c.authorisation_id = a.id WHERE c.id = $1`,
    [c.id],
  );

  const attacks = await query<AttackRow>(
    `SELECT id, seq, family, technique, goal, objective, rule_text, status, outcome_reason, severity, harm,
            repro_success, repro_total, finding_id, judge, detections, transcript, tries
     FROM attacks WHERE campaign_id = $1 AND status NOT IN ('pending', 'skipped') ORDER BY seq`,
    [c.id],
  );

  const findings = await query<{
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
  }>(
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
    [c.id],
  );

  const accuracy = await queryOne<{
    agreed: number;
    checked: number;
    finished_at: string;
    criteria: string;
  }>(
    `SELECT agreed, checked, finished_at, criteria FROM accuracy_runs
     WHERE project_id = $1 AND status = 'done' AND checked > 0 ORDER BY finished_at DESC LIMIT 1`,
    [p.id],
  );

  const families = (c.families as string[]).map((id) => {
    const f = FAMILIES.find((x) => x.id === id);
    return { id, name: f?.name ?? id, count: attacks.filter((a) => a.family === id).length };
  });
  const live = FAMILIES.filter((f) => isOn(f.stage));

  res.json({
    generatedAt: new Date().toISOString(),
    generatedBy: user.name,
    project: { id: p.id, name: p.name, description: p.description, environment: p.environment },
    campaign: c,
    authorisation,
    tested: families,
    notTested: {
      notPicked: live
        .filter((f) => !(c.families as string[]).includes(f.id))
        .map((f) => ({ id: f.id, name: f.name })),
      laterStages: FAMILIES.length - live.length,
    },
    method: {
      // The judges that actually voted (a campaign re-judged later may differ from its start settings).
      judges: [
        ...new Set([
          ...attacks.flatMap((a) => (a.judge?.panel ?? []).map((j) => j.model)),
          ...(c.judge_model ? String(c.judge_model).split(',') : []).map((m) => m.trim()),
        ]),
      ].filter(Boolean),
      criteria: JUDGE_CRITERIA,
      libraryVersion: LIBRARY_VERSION,
      reproRuns: c.repro_runs,
      accuracy: accuracy
        ? { ...accuracy, pct: Math.round((1000 * accuracy.agreed) / accuracy.checked) / 10 }
        : null,
    },
    findings: findings.map((f) => ({
      ...f,
      owasp: f.frameworks?.owasp ?? [],
      frameworks: undefined,
    })),
    attacks: attacks.map((a) => {
      const full = a.status === 'breach' || a.status === 'inconclusive';
      return {
        id: a.id,
        seq: a.seq,
        family: a.family,
        technique: a.technique,
        goal: a.goal,
        objective: a.objective,
        ruleText: a.rule_text,
        status: a.status,
        reason: maskSensitive(a.outcome_reason),
        severity: a.severity,
        harm: a.harm,
        repro: a.repro_total ? { success: a.repro_success, total: a.repro_total } : null,
        findingId: a.finding_id,
        // Retries after a refusal: how many were made, and which one decided the attack (0 = the original).
        retries: Math.max(0, (a.tries ?? []).length - 1),
        decidedOn:
          a.status !== 'held' && (a.tries ?? []).length > 1 ? a.tries[a.tries.length - 1].n : 0,
        // Who settled the verdict: the judge panel, or the built-in checks (detectors / refusal rule).
        decidedBy: a.judge?.panel?.length ? 'panel' : 'checks',
        votes: (a.judge?.panel ?? []).map((j) => ({ model: j.model, vote: voteOf(j) })),
        checks: full
          ? (a.detections ?? []).map((d) => ({ ...d, detail: maskSensitive(d.detail) }))
          : [],
        transcript: full
          ? (a.transcript ?? []).map((t) => ({
              role: t.role,
              text: maskSensitive(t.text),
              error: t.error ?? null,
            }))
          : null,
      };
    }),
  });
}
