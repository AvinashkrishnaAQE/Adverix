import { Redis } from 'ioredis';

import { logger } from '../utils/logger.js';
import { env } from './env.js';

/**
 * Redis is NOT used in MVP-1. This client exists so the BullMQ queue driver (see
 * src/jobs/queue.ts) can be switched on later with QUEUE_DRIVER=bullmq and REDIS_URL.
 * Nothing calls getRedis() while QUEUE_DRIVER=inprocess, so no connection is opened.
 */
let client: Redis | null = null;

export function getRedis(): Redis {
  if (client) return client;
  const url = env().REDIS_URL;
  if (!url) throw new Error('REDIS_URL is not set; Redis is disabled in this configuration.');
  client = new Redis(url, { maxRetriesPerRequest: null, lazyConnect: true });
  client.on('error', (err) => logger.error({ err: err.message }, 'Redis error'));
  return client;
}

export async function closeRedis(): Promise<void> {
  if (client) {
    await client.quit().catch(() => undefined);
    client = null;
  }
}
