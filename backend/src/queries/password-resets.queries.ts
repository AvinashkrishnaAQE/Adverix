/** Every query on the password_resets table (reset and invite links; only token hashes are stored). */
import { type Db, query, queryOne } from '../shared/config/database.js';

export type LinkPurpose = 'reset' | 'invite';

/** What a link is for, if it still works (unused, not expired, account active). */
export async function findValidLinkPurpose(tokenHash: string): Promise<LinkPurpose | null> {
  const row = await queryOne<{ purpose: LinkPurpose }>(
    `SELECT r.purpose FROM password_resets r JOIN users u ON u.id = r.user_id
     WHERE r.token_hash = $1 AND r.used_at IS NULL AND r.expires_at > now() AND u.is_active`,
    [tokenHash],
  );
  return row?.purpose ?? null;
}

/** Same check, locking the link row: use inside a transaction. */
export async function lockValidLink(
  tokenHash: string,
  db: Db,
): Promise<{ id: string; user_id: string; purpose: LinkPurpose } | null> {
  return queryOne(
    `SELECT r.id, r.user_id, r.purpose FROM password_resets r JOIN users u ON u.id = r.user_id
     WHERE r.token_hash = $1 AND r.used_at IS NULL AND r.expires_at > now() AND u.is_active
     FOR UPDATE OF r`,
    [tokenHash],
    db,
  );
}

export async function countResetLinksLastHour(userId: string): Promise<number> {
  const row = await queryOne<{ n: number }>(
    `SELECT count(*)::int AS n FROM password_resets
     WHERE user_id = $1 AND purpose = 'reset' AND created_at > now() - interval '1 hour'`,
    [userId],
  );
  return row?.n ?? 0;
}

/** Marks every unused link of a user as used, so none of them works any more. */
export async function useUpLinks(userId: string, db?: Db): Promise<void> {
  await query(
    'UPDATE password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL',
    [userId],
    db,
  );
}

export async function insertLink(v: {
  userId: string;
  tokenHash: string;
  minutes: number;
  ip: string | null;
  purpose: LinkPurpose;
}): Promise<void> {
  await query(
    `INSERT INTO password_resets (user_id, token_hash, expires_at, ip, purpose)
     VALUES ($1, $2, now() + make_interval(mins => $3), $4, $5)`,
    [v.userId, v.tokenHash, v.minutes, v.ip, v.purpose],
  );
}
