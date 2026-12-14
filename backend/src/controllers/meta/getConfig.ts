import type { Request, Response } from 'express';

import { LIBRARY_VERSION, libraryCounts, OPERATORS } from '../../catalog/attack-library.js';
import { FAMILIES, FRAMEWORK_NOTE } from '../../catalog/families.js';
import { HARM_LABEL } from '../../catalog/fixes.js';
import {
  AGENTS,
  CHANNELS,
  enabledStage,
  SCREENS,
  STAGES,
  TARGET_TYPES,
} from '../../catalog/stages.js';
import { llmStatus } from '../../services/llm/openrouter.js';
import { env } from '../../shared/config/env.js';

/** Everything the web app needs to render gating, families, channels and agents. */
export default async function getConfig(_req: Request, res: Response): Promise<void> {
  const e = env();
  res.json({
    stages: STAGES,
    enabledStage: enabledStage(),
    screens: SCREENS,
    channels: CHANNELS,
    targetTypes: TARGET_TYPES,
    agents: AGENTS,
    families: FAMILIES,
    frameworkNote: FRAMEWORK_NOTE,
    harms: HARM_LABEL,
    llm: llmStatus(),
    library: { version: LIBRARY_VERSION, counts: libraryCounts(), operators: OPERATORS },
    limits: {
      maxAttacks: e.CAMPAIGN_MAX_ATTACKS,
      reproRuns: e.CAMPAIGN_REPRO_RUNS,
      targetRps: e.CAMPAIGN_TARGET_RPS,
    },
  });
}
