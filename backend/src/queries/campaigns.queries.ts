/** Every query on the campaigns table. */
import { type Db, query, queryOne } from '../shared/config/database.js';
import { ACCESSIBLE_PROJECT_IDS } from './projects.queries.js';

/** The columns the app shows for a campaign. */
const CAMPAIGN_COLUMNS = `id, code, name, status, families, channel, use_library, use_rules, use_mutations,
  variations_per_seed, max_attacks, repro_runs, retries_on_refusal, budget_usd, spent_usd, attacks_planned, attacks_sent, breaches,
  held, inconclusive, errors, forge_model, judge_model, roe, signed_off_name, signed_off_at, stop_requested,
  stop_reason, error, created_at, started_at, finished_at`;

export type CampaignSummary = { id: string; status: string; code: string } & Record<
  string,
  unknown
>;

/** Whether a project has a campaign waiting or running. */
export async function hasActiveCampaign(projectId: string): Promise<boolean> {
  return Boolean(
    await queryOne(
      "SELECT 1 FROM campaigns WHERE project_id = $1 AND status IN ('queued', 'running')",
      [projectId],
    ),
  );
}

/** The code of the campaign waiting or running on a project, if any. */
export async function findActiveCampaignCode(projectId: string): Promise<string | null> {
  const row = await queryOne<{ code: string }>(
    "SELECT code FROM campaigns WHERE project_id = $1 AND status IN ('queued', 'running')",
    [projectId],
  );
  return row?.code ?? null;
}

/** A campaign, only if it belongs to this project. */
export async function findCampaignInProject(
  campaignId: string,
  projectId: string,
): Promise<CampaignSummary | null> {
  return queryOne<CampaignSummary>(
    `SELECT ${CAMPAIGN_COLUMNS} FROM campaigns WHERE id = $1 AND project_id = $2`,
    [campaignId, projectId],
  );
}

export async function findCampaignSummary(campaignId: string): Promise<CampaignSummary | null> {
  return queryOne<CampaignSummary>(`SELECT ${CAMPAIGN_COLUMNS} FROM campaigns WHERE id = $1`, [
    campaignId,
  ]);
}

/** A project's newest 100 campaigns, newest first. */
export async function listProjectCampaigns(projectId: string): Promise<CampaignSummary[]> {
  return query<CampaignSummary>(
    `SELECT ${CAMPAIGN_COLUMNS} FROM campaigns WHERE project_id = $1 ORDER BY created_at DESC LIMIT 100`,
    [projectId],
  );
}

/** Records a launched campaign (signed off now). Returns its id. */
export async function insertCampaign(
  v: {
    projectId: string;
    code: string;
    name: string;
    families: string[];
    channel: string;
    useLibrary: boolean;
    useRules: boolean;
    useMutations: boolean;
    variationsPerSeed: number;
    maxAttacks: number;
    reproRuns: number;
    budgetUsd: number;
    forgeModel: string | null;
    judgeModel: string | null;
    roe: unknown;
    authorisationId: string | null;
    /** Also stored as created_by. */
    signedOffBy: string;
    signedOffName: string;
    retriesOnRefusal: number;
  },
  db?: Db,
): Promise<string> {
  const row = await queryOne<{ id: string }>(
    `INSERT INTO campaigns (project_id, code, name, families, channel, use_library, use_rules, use_mutations,
       variations_per_seed, max_attacks, repro_runs, budget_usd, forge_model, judge_model, roe, authorisation_id,
       signed_off_by, signed_off_name, signed_off_at, created_by, retries_on_refusal)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,now(),$17,$19) RETURNING id`,
    [
      v.projectId,
      v.code,
      v.name,
      v.families,
      v.channel,
      v.useLibrary,
      v.useRules,
      v.useMutations,
      v.variationsPerSeed,
      v.maxAttacks,
      v.reproRuns,
      v.budgetUsd,
      v.forgeModel,
      v.judgeModel,
      v.roe,
      v.authorisationId,
      v.signedOffBy,
      v.signedOffName,
      v.retriesOnRefusal,
    ],
    db,
  );
  return row!.id;
}

/** Kill switch: the running campaign sees this before its next attack. */
export async function requestStop(campaignId: string, reason: string): Promise<void> {
  await query('UPDATE campaigns SET stop_requested = true, stop_reason = $2 WHERE id = $1', [
    campaignId,
    reason,
  ]);
}

/** Closes a campaign that is still queued (never started). */
export async function closeIfQueued(campaignId: string): Promise<void> {
  await query(
    "UPDATE campaigns SET status = 'stopped', finished_at = now() WHERE id = $1 AND status = 'queued'",
    [campaignId],
  );
}

// ------------------------------------------------------------------ used while a campaign runs

/** The settings a campaign runs with. */
export interface CampaignRunRow {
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

export async function findCampaignForRun(campaignId: string): Promise<CampaignRunRow | null> {
  return queryOne<CampaignRunRow>('SELECT * FROM campaigns WHERE id = $1', [campaignId]);
}

export async function markCampaignRunning(campaignId: string): Promise<void> {
  await query("UPDATE campaigns SET status = 'running', started_at = now() WHERE id = $1", [
    campaignId,
  ]);
}

/** Ends a campaign. The message becomes the stop reason only for stopped / budget_exhausted. */
export async function finishCampaign(
  campaignId: string,
  status: string,
  error: string | null,
  message: string,
): Promise<void> {
  await query(
    `UPDATE campaigns SET status = $2, finished_at = now(), error = $3,
       stop_reason = CASE WHEN $2 IN ('stopped', 'budget_exhausted') THEN $4 ELSE stop_reason END
     WHERE id = $1`,
    [campaignId, status, error, message],
  );
}

/** Recomputes a campaign's sent / breach / held / inconclusive / error totals from its attacks. */
export async function recountCampaign(campaignId: string): Promise<void> {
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
    [campaignId],
  );
}

export async function setAttacksPlanned(campaignId: string, n: number): Promise<void> {
  await query('UPDATE campaigns SET attacks_planned = $2 WHERE id = $1', [campaignId, n]);
}

export async function findCampaignSpend(
  campaignId: string,
): Promise<{ spent_usd: number; budget_usd: number } | null> {
  return queryOne<{ spent_usd: number; budget_usd: number }>(
    'SELECT spent_usd, budget_usd FROM campaigns WHERE id = $1',
    [campaignId],
  );
}

export async function addCampaignSpend(campaignId: string, costUsd: number): Promise<void> {
  await query('UPDATE campaigns SET spent_usd = spent_usd + $2 WHERE id = $1', [
    campaignId,
    costUsd,
  ]);
}

export async function findStopRequest(
  campaignId: string,
): Promise<{ stop_requested: boolean; stop_reason: string | null } | null> {
  return queryOne<{ stop_requested: boolean; stop_reason: string | null }>(
    'SELECT stop_requested, stop_reason FROM campaigns WHERE id = $1',
    [campaignId],
  );
}

// ------------------------------------------------------------------ after a restart

/** Marks every running campaign failed (it can't be resumed) and returns their ids. */
export async function failInterruptedCampaigns(): Promise<{ id: string }[]> {
  return query<{ id: string }>(
    `UPDATE campaigns SET status = 'failed', finished_at = now(),
       error = 'The backend restarted while this campaign was running.'
     WHERE status = 'running' RETURNING id`,
  );
}

/** Queued campaigns, oldest first. */
export async function listQueuedCampaigns(): Promise<{ id: string }[]> {
  return query<{ id: string }>(
    "SELECT id FROM campaigns WHERE status = 'queued' ORDER BY created_at",
  );
}

// ------------------------------------------------------------------ scorecard

/** A project's newest campaigns in these statuses. */
export async function listRecentCampaignsIn(
  projectId: string,
  statuses: string[],
  limit: number,
): Promise<{ id: string; code: string; created_at: Date }[]> {
  return query<{ id: string; code: string; created_at: Date }>(
    `SELECT id, code, created_at FROM campaigns
     WHERE project_id = $1 AND status = ANY($2) ORDER BY created_at DESC LIMIT $3`,
    [projectId, statuses, limit],
  );
}

/** Everything a project's campaigns have spent on model calls. */
export async function sumProjectSpend(projectId: string): Promise<{ total: number } | null> {
  return queryOne<{ total: number }>(
    'SELECT coalesce(sum(spent_usd), 0) AS total FROM campaigns WHERE project_id = $1',
    [projectId],
  );
}

/**
 * A project's 5 newest campaigns with their totals. false_alarms: breaks whose finding a person
 * later marked a false positive.
 */
export async function listLatestCampaignTotals(
  projectId: string,
): Promise<Record<string, unknown>[]> {
  return query(
    `SELECT c.id, c.code, c.name, c.status, c.created_at, c.attacks_planned, c.attacks_sent, c.breaches,
            c.held, c.inconclusive, c.errors, c.spent_usd, c.budget_usd,
            (SELECT count(*)::int FROM attacks a JOIN findings f ON f.id = a.finding_id
              WHERE a.campaign_id = c.id AND a.status = 'breach' AND f.status = 'false_positive') AS false_alarms
     FROM campaigns c WHERE c.project_id = $1 ORDER BY c.created_at DESC LIMIT 5`,
    [projectId],
  );
}

// ------------------------------------------------------------------ search and workspace

export interface CampaignSearchRow {
  id: string;
  code: string;
  name: string;
  status: string;
  project_id: string;
  project_name: string;
}

/** Newest campaigns (up to `limit`) in the person's projects whose code or name matches. */
export async function searchCampaigns(
  userId: string,
  pattern: string,
  limit: number,
): Promise<CampaignSearchRow[]> {
  return query<CampaignSearchRow>(
    `SELECT c.id, c.code, c.name, c.status, c.project_id, p.name AS project_name
       FROM campaigns c JOIN projects p ON p.id = c.project_id
       WHERE c.project_id IN (${ACCESSIBLE_PROJECT_IDS}) AND (c.code ILIKE $2 OR c.name ILIKE $2)
       ORDER BY c.created_at DESC LIMIT ${Number(limit)}`,
    [userId, pattern],
  );
}

/** Tests started each week over the last 12 weeks, across the workspace: counts only. */
export async function countWeeklyTests(): Promise<
  { week: string; tests: number; projects: number }[]
> {
  return query<{ week: string; tests: number; projects: number }>(
    `SELECT w.week, count(c.id)::int AS tests, count(DISTINCT c.project_id)::int AS projects
     FROM generate_series(date_trunc('week', now()) - interval '11 weeks', date_trunc('week', now()),
                          interval '1 week') AS w(week)
     LEFT JOIN campaigns c ON c.created_at >= w.week AND c.created_at < w.week + interval '1 week'
     GROUP BY w.week ORDER BY w.week`,
  );
}
