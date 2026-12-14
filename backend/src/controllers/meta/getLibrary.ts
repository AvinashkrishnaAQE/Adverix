import type { Request, Response } from 'express';

import { allSeeds, fill, LIBRARY_VERSION, OPERATORS } from '../../catalog/attack-library.js';
import { FIXES } from '../../catalog/fixes.js';

/** The attack library, read-only. Placeholders are shown as written. */
export default async function getLibrary(_req: Request, res: Response): Promise<void> {
  res.json({
    version: LIBRARY_VERSION,
    operators: OPERATORS,
    fixes: FIXES,
    seeds: allSeeds().map((s) => ({
      ...s,
      turns: s.turns.map((t) => fill(t, { bot: '{BOT}', rule: s.perRule ? '{RULE}' : undefined })),
    })),
  });
}
