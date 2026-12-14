import type { Request, Response } from 'express';

import { llmStatus } from '../../services/llm/openrouter.js';
import { queryOne } from '../../shared/config/database.js';
import { env } from '../../shared/config/env.js';

export default async function getHealth(_req: Request, res: Response): Promise<void> {
  let db: { ok: boolean; error?: string } = { ok: true };
  try {
    await queryOne('SELECT 1');
  } catch (err) {
    // Type only, never the message (it can contain connection details).
    db = { ok: false, error: (err as Error).name };
  }
  const llm = llmStatus();
  res.status(db.ok ? 200 : 503).json({
    status: db.ok ? 'ok' : 'degraded',
    postgres: db,
    queue: { driver: env().QUEUE_DRIVER },
    redis: { enabled: env().QUEUE_DRIVER === 'bullmq' },
    openrouter: {
      configured: llm.configured,
      forge: Boolean(llm.forge),
      judge: Boolean(llm.judge),
    },
  });
}
