import 'dotenv/config';

import { createApp } from './app.js';
import { campaignQueue, recoverCampaigns } from './jobs/queue.js';
import { pingDatabase } from './queries/system.queries.js';
import { closePool } from './shared/config/database.js';
import { env } from './shared/config/env.js';
import { closeRedis } from './shared/config/redis.js';
import { logger } from './shared/utils/logger.js';

async function main(): Promise<void> {
  // Fails fast with a list of missing or invalid variables.
  const e = env();

  await pingDatabase();
  logger.info({ database: e.DB_NAME }, 'Postgres connected');

  const queue = await campaignQueue();
  await recoverCampaigns();
  logger.info({ driver: e.QUEUE_DRIVER }, 'Campaign queue ready');

  const server = createApp().listen(e.PORT, () => {
    logger.info(`Provvex API listening on http://localhost:${e.PORT}`);
  });

  let closing = false;
  const shutdown = async (signal: string) => {
    if (closing) return;
    closing = true;
    logger.info({ signal }, 'Shutting down');
    server.close();
    await queue.close().catch(() => undefined);
    await closeRedis();
    await closePool();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  logger.fatal({ err: (err as Error).message }, 'Provvex API failed to start');
  process.exit(1);
});
