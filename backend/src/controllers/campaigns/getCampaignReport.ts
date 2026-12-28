import type { Request, Response } from 'express';

import { JUDGE_CRITERIA, voteOf } from '../../agents/myJudge.js';
import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { LIBRARY_VERSION } from '../../catalog/attack-library.js';
import { FAMILIES } from '../../catalog/families.js';
import { isOn } from '../../catalog/stages.js';
import { loadCampaign } from '../../services/campaigns/campaign.service.js';
import { maskSensitive } from '../../services/reports/redact.js';
import { findLatestAccuracy } from '../../queries/accuracy-runs.queries.js';
import { listReportAttacks } from '../../queries/attacks.queries.js';
import { findCampaignAuthorisation } from '../../queries/authorisations.queries.js';
import { listReportFindings } from '../../queries/findings.queries.js';

const FINISHED = ['completed', 'stopped', 'budget_exhausted', 'failed'];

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

  const authorisation = await findCampaignAuthorisation(c.id);

  const attacks = await listReportAttacks(c.id);

  const findings = await listReportFindings(c.id);

  const accuracy = await findLatestAccuracy(p.id);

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
