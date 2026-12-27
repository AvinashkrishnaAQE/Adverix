/**
 * Prints how many campaigns are running right now (a single number). The auto-deploy uses it to
 * wait before restarting the backend: a restart stops a running campaign and marks it failed.
 *
 *   npm run campaigns:running -w backend
 */
import 'dotenv/config';

import { closePool, getPool } from '../src/shared/config/database.js';

async function main() {
  const { rows } = await getPool().query<{ n: string }>(
    "SELECT count(*)::text AS n FROM campaigns WHERE status = 'running'",
  );
  process.stdout.write(`${rows[0]?.n ?? '0'}\n`);
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => closePool());
