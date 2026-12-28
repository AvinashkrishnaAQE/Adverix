import pg, { type PoolClient, type QueryResultRow } from 'pg';

import { logger } from '../utils/logger.js';
import { env } from './env.js';

// TIMESTAMP WITHOUT TIME ZONE is not used in our schema (all timestamptz), but parse it as UTC
// anyway so a stray column never shifts by the local offset.
pg.types.setTypeParser(1114, (v: string) => (v ? new Date(v.replace(' ', 'T') + 'Z') : v));
// NUMERIC -> number (money columns are small; we never need arbitrary precision here).
pg.types.setTypeParser(1700, (v: string) => (v === null ? null : Number(v)));
// BIGINT (count(*)) -> number.
pg.types.setTypeParser(20, (v: string) => (v === null ? null : Number(v)));

let pool: pg.Pool | null = null;

/**
 * One small pool. The AWS RDS cluster is shared with other developers' backends, so keep `max` low.
 */
export function getPool(): pg.Pool {
  if (pool) return pool;
  const e = env();
  pool = new pg.Pool({
    host: e.DB_HOST,
    port: e.DB_PORT,
    user: e.DB_USER,
    password: e.DB_PASSWORD,
    database: e.DB_NAME,
    ssl: e.DB_SSL ? { rejectUnauthorized: false } : undefined,
    max: e.DB_POOL_MAX,
    min: 1,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
    idleTimeoutMillis: 60_000,
    connectionTimeoutMillis: 10_000,
    application_name: 'provvex-backend',
  });
  pool.on('error', (err) => logger.error({ err: err.message }, 'Idle pg client error'));
  return pool;
}

/** Where a query runs: the shared pool, or a transaction's client (see withTransaction). */
export type Db = pg.Pool | PoolClient;

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
  db?: Db,
): Promise<T[]> {
  const res = await (db ?? getPool()).query<T>(text, params);
  return res.rows;
}

export async function queryOne<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
  db?: Db,
): Promise<T | null> {
  const rows = await query<T>(text, params, db);
  return rows[0] ?? null;
}

export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
