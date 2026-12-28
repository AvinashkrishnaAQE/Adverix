/** Every query on the campaigns table. */
import { type Db, query, queryOne } from '../shared/config/database.js';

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
