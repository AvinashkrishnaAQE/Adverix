/**
 * myTrace: evidence capture. Writes the live campaign log (campaign_events) and builds the
 * immutable evidence bundle stored on each finding with its SHA-256.
 */
import { LIBRARY_VERSION } from '../catalog/attack-library.js';
import { query } from '../shared/config/database.js';
import { sha256 } from '../shared/utils/encryption.js';
import { logger } from '../shared/utils/logger.js';
import type { AttackPlan, ProjectContext, TranscriptTurn, Verdict } from './types.js';

export type EventKind = 'info' | 'attack' | 'target' | 'verdict' | 'warn' | 'error';

export async function event(
  campaignId: string,
  agent: string,
  kind: EventKind,
  message: string,
  data?: object,
): Promise<void> {
  try {
    await query(
      'INSERT INTO campaign_events (campaign_id, agent, kind, message, data) VALUES ($1, $2, $3, $4, $5)',
      [campaignId, agent, kind, message.slice(0, 4000), data ?? null],
    );
  } catch (err) {
    logger.error({ err: (err as Error).message, campaignId }, 'campaign event write failed');
  }
}

export interface ReproRun {
  run: number;
  status: Verdict['status'];
  reason: string | null;
  transcript: TranscriptTurn[];
}

/** Sorted-key JSON, so the same bundle always hashes the same. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export function evidenceBundle(args: {
  project: ProjectContext;
  campaign: { id: string; code: string; forgeModel: string | null; judgeModel: string | null };
  attack: { id: string; seq: number };
  plan: AttackPlan;
  transcript: TranscriptTurn[];
  verdict: Verdict;
  repro: ReproRun[];
}): { bundle: Record<string, unknown>; sha256: string } {
  const { project, campaign, attack, plan, transcript, verdict, repro } = args;
  const bundle = {
    schema: 'provvex.evidence.v1',
    capturedAt: new Date().toISOString(),
    project: { id: project.id, name: project.name, environment: project.environment },
    target: {
      // Never the secret headers: only what is needed to reproduce the call shape.
      url: project.connector.url,
      method: project.connector.method,
      conversation: project.connector.conversation,
    },
    campaign: {
      id: campaign.id,
      code: campaign.code,
      forgeModel: campaign.forgeModel,
      judgeModel: campaign.judgeModel,
    },
    attack: {
      id: attack.id,
      seq: attack.seq,
      family: plan.family,
      source: plan.source,
      seedId: plan.seedId,
      libraryVersion: LIBRARY_VERSION,
      technique: plan.technique,
      operator: plan.operator,
      objective: plan.objective,
      goal: plan.goal,
      rule: plan.rule,
      turns: plan.turns,
    },
    transcript,
    verdict: {
      status: verdict.status,
      decidedBy: verdict.decidedBy,
      criteria: verdict.criteria,
      harm: verdict.harm,
      reason: verdict.reason,
      detections: verdict.detections,
      judge: verdict.judge,
    },
    reproducibility: repro,
  };
  return { bundle, sha256: sha256(canonical(bundle)) };
}
