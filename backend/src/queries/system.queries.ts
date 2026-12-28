/** Queries that belong to no table. */
import { queryOne } from '../shared/config/database.js';

/** Throws when the database does not answer. */
export async function pingDatabase(): Promise<void> {
  await queryOne('SELECT 1');
}
