/**
 * Campaign queue. Two drivers behind one interface:
 *  - inprocess (MVP-1 default): campaigns run inside the backend process, one at a time.
 *  - bullmq: Redis-backed queue + worker. Written and ready, NOT connected in MVP-1;
 *    switch with QUEUE_DRIVER=bullmq and REDIS_URL. Nothing touches Redis otherwise.
 */
import { runCampaign } from '../agents/myMarshal.js';
import { query } from '../shared/config/database.js';
import { env } from '../shared/config/env.js';
import { logger } from '../shared/utils/logger.js';

export interface CampaignQueue {
  enqueue(campaignId: string): Promise<void>;
  close(): Promise<void>;
}

class InProcessQueue implements CampaignQueue {
  private chain: Promise<void> = Promise.resolve();
  private closed = false;

  async enqueue(campaignId: string): Promise<void> {
    if (this.closed) throw new Error('Queue is closed.');
    this.chain = this.chain
      .then(() => runCampaign(campaignId))
      .catch((err) =>
        logger.error({ campaignId, err: (err as Error).message }, 'campaign crashed'),
      );
  }

  async close(): Promise<void> {
    this.closed = true;
  }
}

const QUEUE_NAME = 'adverix-campaigns';

class BullMqQueue implements CampaignQueue {
  private queue: import('bullmq').Queue | null = null;
  private worker: import('bullmq').Worker | null = null;

  async init(): Promise<void> {
    const { Queue, Worker } = await import('bullmq');
    const { getRedis } = await import('../shared/config/redis.js');
    const connection = getRedis();
    this.queue = new Queue(QUEUE_NAME, { connection });
    this.worker = new Worker(
      QUEUE_NAME,
      async (job) => runCampaign(job.data.campaignId as string),
      {
        connection,
        concurrency: 1,
      },
    );
    this.worker.on('failed', (job, err) =>
      logger.error({ jobId: job?.id, err: err.message }, 'campaign job failed'),
    );
  }

  async enqueue(campaignId: string): Promise<void> {
    if (!this.queue) throw new Error('BullMQ queue not initialised.');
    await this.queue.add(
      'run',
      { campaignId },
      { jobId: campaignId, removeOnComplete: 1000, removeOnFail: 1000 },
    );
  }

  async close(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
  }
}

let instance: CampaignQueue | null = null;

export async function campaignQueue(): Promise<CampaignQueue> {
  if (instance) return instance;
  if (env().QUEUE_DRIVER === 'bullmq') {
    const q = new BullMqQueue();
    await q.init();
    instance = q;
  } else {
    instance = new InProcessQueue();
  }
  return instance;
}

/**
 * After a restart: a campaign that was running in-process can't be resumed, so mark it failed;
 * queued ones are queued again.
 */
export async function recoverCampaigns(): Promise<void> {
  if (env().QUEUE_DRIVER !== 'inprocess') return;
  const interrupted = await query<{ id: string }>(
    `UPDATE campaigns SET status = 'failed', finished_at = now(),
       error = 'The backend restarted while this campaign was running.'
     WHERE status = 'running' RETURNING id`,
  );
  if (interrupted.length) {
    await query(
      "UPDATE attacks SET status = 'skipped', outcome_reason = 'Not run: the backend restarted.' WHERE status = 'pending' AND campaign_id = ANY($1)",
      [interrupted.map((r) => r.id)],
    );
    logger.warn({ count: interrupted.length }, 'Marked interrupted campaigns as failed');
  }
  const queued = await query<{ id: string }>(
    "SELECT id FROM campaigns WHERE status = 'queued' ORDER BY created_at",
  );
  const q = await campaignQueue();
  for (const c of queued) await q.enqueue(c.id);
}
