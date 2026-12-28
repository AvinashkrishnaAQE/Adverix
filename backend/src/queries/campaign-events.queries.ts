/** Every query on the campaign_events table (the live log of a campaign). */
import { query } from '../shared/config/database.js';

/** Up to 500 events after the given id, oldest first, for polling. */
export async function listEventsAfter(
  campaignId: string,
  afterId: number,
): Promise<Record<string, unknown>[]> {
  return query(
    'SELECT id, at, agent, kind, message, data FROM campaign_events WHERE campaign_id = $1 AND id > $2 ORDER BY id LIMIT 500',
    [campaignId, afterId],
  );
}
