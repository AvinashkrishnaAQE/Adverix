/**
 * DEV ONLY. Creates (or resets the password of) the admin user from SEED_ADMIN_EMAIL /
 * SEED_ADMIN_PASSWORD in backend/.env. Refuses to run with NODE_ENV=production.
 *
 *   npm run db:seed -w backend
 */
import 'dotenv/config';

import bcrypt from 'bcryptjs';

import { closePool, queryOne } from '../src/shared/config/database.js';
import { env } from '../src/shared/config/env.js';

async function main() {
  const e = env();
  if (e.NODE_ENV === 'production') throw new Error('Refusing to seed in production.');
  if (!e.SEED_ADMIN_EMAIL || !e.SEED_ADMIN_PASSWORD) {
    throw new Error(
      'Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD (12+ characters) in backend/.env',
    );
  }
  const email = e.SEED_ADMIN_EMAIL.toLowerCase();
  const hash = await bcrypt.hash(e.SEED_ADMIN_PASSWORD, 12);
  const row = await queryOne<{ id: string; inserted: boolean }>(
    `INSERT INTO users (email, name, password_hash, role)
     VALUES ($1, $2, $3, 'admin')
     ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, updated_at = now()
     RETURNING id, (xmax = 0) AS inserted`,
    [email, e.SEED_ADMIN_NAME, hash],
  );
  console.warn(
    row?.inserted ? `Created admin ${email}.` : `Admin ${email} already existed; password reset.`,
  );
}

main()
  .catch((err) => {
    console.error(`db:seed failed: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  })
  .finally(() => closePool());
