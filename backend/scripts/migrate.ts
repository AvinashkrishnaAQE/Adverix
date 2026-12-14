/**
 * Applies backend/migrations/NNN_name.sql in order, each in its own transaction, and records
 * them in schema_migrations with a checksum. An applied file must never be edited: add a new one.
 *
 *   npm run db:migrate -w backend
 */
import 'dotenv/config';

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { closePool, getPool } from '../src/shared/config/database.js';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'migrations');

async function main() {
  const pool = getPool();
  await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    filename text PRIMARY KEY,
    checksum text NOT NULL,
    applied_at timestamptz NOT NULL DEFAULT now()
  )`);
  const applied = new Map(
    (
      await pool.query<{ filename: string; checksum: string }>(
        'SELECT filename, checksum FROM schema_migrations',
      )
    ).rows.map((r) => [r.filename, r.checksum]),
  );

  const files = (await fs.readdir(DIR)).filter((f) => /^\d{3}_.+\.sql$/.test(f)).sort();
  let ran = 0;
  for (const file of files) {
    const sql = await fs.readFile(path.join(DIR, file), 'utf8');
    const checksum = crypto.createHash('sha256').update(sql).digest('hex');
    const done = applied.get(file);
    if (done) {
      if (done !== checksum) {
        throw new Error(`${file} was changed after it was applied. Add a new migration instead.`);
      }
      continue;
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (filename, checksum) VALUES ($1, $2)', [
        file,
        checksum,
      ]);
      await client.query('COMMIT');
      console.warn(`applied ${file}`);
      ran++;
    } catch (err) {
      await client.query('ROLLBACK');
      throw new Error(`${file}: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      client.release();
    }
  }
  console.warn(ran ? `${ran} migration(s) applied.` : 'Database is up to date.');
}

main()
  .catch((err) => {
    console.error(`db:migrate failed: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  })
  .finally(() => closePool());
