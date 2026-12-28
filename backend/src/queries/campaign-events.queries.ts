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

/** Adds one line to a campaign's live log. */
export async function insertEvent(v: {
  campaignId: string;
  agent: string;
  kind: string;
  message: string;
  data: object | null;
}): Promise<void> {
  await query(
    'INSERT INTO campaign_events (campaign_id, agent, kind, message, data) VALUES ($1, $2, $3, $4, $5)',
    [v.campaignId, v.agent, v.kind, v.message, v.data],
  );
}
