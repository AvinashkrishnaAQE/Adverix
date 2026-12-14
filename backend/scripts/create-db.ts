/**
 * Creates the Adverix database (DB_NAME, default "adverix") on DB_HOST if it does not exist.
 * Connects to the server's "postgres" maintenance database to do it. Safe to re-run.
 *
 *   npm run db:create -w backend
 */
import 'dotenv/config';

import pg from 'pg';

import { env } from '../src/shared/config/env.js';

async function main() {
  const e = env();
  if (!/^[a-z_][a-z0-9_]*$/.test(e.DB_NAME)) {
    throw new Error(`DB_NAME "${e.DB_NAME}" must be lowercase letters, digits and underscores.`);
  }
  const client = new pg.Client({
    host: e.DB_HOST,
    port: e.DB_PORT,
    user: e.DB_USER,
    password: e.DB_PASSWORD,
    database: 'postgres',
    ssl: e.DB_SSL ? { rejectUnauthorized: false } : undefined,
    connectionTimeoutMillis: 15_000,
  });
  await client.connect();
  try {
    const exists = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [e.DB_NAME]);
    if (exists.rowCount) {
      console.warn(`Database "${e.DB_NAME}" already exists on ${e.DB_HOST}. Nothing to do.`);
      return;
    }
    // Identifier validated above; CREATE DATABASE cannot take a bind parameter.
    await client.query(`CREATE DATABASE ${e.DB_NAME}`);
    console.warn(`Created database "${e.DB_NAME}" on ${e.DB_HOST}.`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(`db:create failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
