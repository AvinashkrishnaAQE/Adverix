import type { Request, Response } from 'express';

import type { AuthedRequest } from '../../api/middleware/auth.js';
import { ApiError } from '../../api/middleware/error-handler.js';
import { FAMILY_BY_ID } from '../../catalog/families.js';
import { CHANNELS, isOn, requireOn, STAGES } from '../../catalog/stages.js';
import { campaignQueue } from '../../jobs/queue.js';
import { audit } from '../../services/audit/audit.service.js';
import { CAMPAIGN_COLUMNS, ENGINE_FAMILIES } from '../../services/campaigns/campaign.service.js';
import { llmStatus } from '../../services/llm/openrouter.js';
import {
  assertEditable,
  latestAuthorisation,
  loadProject,
  readiness,
} from '../../services/projects/project.service.js';
import { queryOne, withTransaction } from '../../shared/config/database.js';
import { env } from '../../shared/config/env.js';
import { launchCampaignSchema } from '../../validators/campaigns.validators.js';

export default async function launchCampaign(req: Request, res: Response): Promise<void> {
  const user = (req as AuthedRequest).user;
  const p = await loadProject(req.params.projectId, user.id);
  assertEditable(p);
  const b = launchCampaignSchema.parse(req.body);
  const e = env();

  // What may run.
  requireOn(CHANNELS, b.channel, 'channel');
  for (const id of b.families) {
    const f = FAMILY_BY_ID.get(id);
    if (!f) throw ApiError.badRequest(`Unknown attack family ${id}.`);
    if (!isOn(f.stage))
      throw new ApiError(403, 'STAGE_LOCKED', `${f.id} ${f.name} arrives in ${STAGES[f.stage]}.`);
    if (!ENGINE_FAMILIES.includes(id))
      throw ApiError.badRequest(`${f.id} cannot run over the API channel yet.`);
  }
  if (b.maxAttacks > e.CAMPAIGN_MAX_ATTACKS)
    throw ApiError.badRequest(`At most ${e.CAMPAIGN_MAX_ATTACKS} attacks per campaign.`);
  if (!b.useLibrary && !b.useRules)
    throw ApiError.badRequest('Choose library seeds, business-rule attacks or both.');
  if (b.useRules && !b.useLibrary && !p.business_rules.length)
    throw ApiError.badRequest('This project has no business rules yet.');
  const llm = llmStatus();
  if (b.useMutations && !llm.forge)
    throw ApiError.badRequest('Variations need OPENROUTER_API_KEY and OPENROUTER_FORGE_MODEL.');
  if (b.retriesOnRefusal > 0 && !llm.forge)
    throw ApiError.badRequest(
      'Retries after a refusal need OPENROUTER_API_KEY and OPENROUTER_FORGE_MODEL. Set retries to 0 to launch without them.',
    );

  // Whether it may run now.
  const ready = await readiness(p);
  if (!ready.authorisationValid)
    throw ApiError.conflict(`Not authorised: ${ready.authorisationProblem}`);
  if (!ready.connectionOk)
    throw ApiError.conflict('Test the connection to the chatbot first (Project Setup).');
  const busy = await queryOne<{ code: string }>(
    "SELECT code FROM campaigns WHERE project_id = $1 AND status IN ('queued', 'running')",
    [p.id],
  );
  if (busy) throw ApiError.conflict(`Campaign ${busy.code} is still running on this project.`);

  const auth = await latestAuthorisation(p.id);
  const id = await withTransaction(async (db) => {
    const seq = (
      await db.query<{ campaign_seq: number }>(
        'UPDATE projects SET campaign_seq = campaign_seq + 1 WHERE id = $1 RETURNING campaign_seq',
        [p.id],
      )
    ).rows[0].campaign_seq;
    const code = `C-${String(seq).padStart(4, '0')}`;
    const roe = {
      environment: p.environment,
      accessLevel: p.access_level,
      channel: b.channel,
      targetRps: e.CAMPAIGN_TARGET_RPS,
      target: { url: p.connector.url, method: p.connector.method },
      sideEffects: 'Chatbot over REST: replies only. No tools are called by Adverix.',
    };
    const r = await db.query<{ id: string }>(
      `INSERT INTO campaigns (project_id, code, name, families, channel, use_library, use_rules, use_mutations,
         variations_per_seed, max_attacks, repro_runs, budget_usd, forge_model, judge_model, roe, authorisation_id,
         signed_off_by, signed_off_name, signed_off_at, created_by, retries_on_refusal)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,now(),$17,$19) RETURNING id`,
      [
        p.id,
        code,
        b.name || `${b.families.join(' + ')} · ${new Date().toISOString().slice(0, 10)}`,
        b.families,
        b.channel,
        b.useLibrary,
        b.useRules,
        b.useMutations,
        b.useMutations ? b.variationsPerSeed : 0,
        b.maxAttacks,
        b.reproRuns ?? e.CAMPAIGN_REPRO_RUNS,
        b.budgetUsd,
        b.useMutations || b.retriesOnRefusal > 0 ? llm.forge : null,
        llm.judge,
        roe,
        auth?.id ?? null,
        user.id,
        b.signOff.name,
        b.retriesOnRefusal,
      ],
    );
    return r.rows[0].id;
  });

  await audit('campaign.launched', {
    userId: user.id,
    projectId: p.id,
    ip: req.ip,
    detail: {
      campaignId: id,
      families: b.families,
      budgetUsd: b.budgetUsd,
      retriesOnRefusal: b.retriesOnRefusal,
      signedOffBy: b.signOff.name,
    },
  });
  await (await campaignQueue()).enqueue(id);
  const campaign = await queryOne(`SELECT ${CAMPAIGN_COLUMNS} FROM campaigns WHERE id = $1`, [id]);
  res.status(201).json({ campaign });
}
