/** Every query on the authorisations table (who approved testing a project, for which dates). */
import { type Db, query, queryOne } from '../shared/config/database.js';

export interface AuthorisationRow {
  id: string;
  approver_name: string;
  approver_email: string | null;
  environment: string;
  valid_from: string;
  valid_to: string;
  scope_note: string;
  created_at: Date;
}

/** The newest authorisation of a project; dates come back as YYYY-MM-DD text. */
export async function findLatestAuthorisation(projectId: string): Promise<AuthorisationRow | null> {
  return queryOne<AuthorisationRow>(
    `SELECT id, approver_name, approver_email, environment, to_char(valid_from, 'YYYY-MM-DD') AS valid_from,
            to_char(valid_to, 'YYYY-MM-DD') AS valid_to, scope_note, created_at
     FROM authorisations WHERE project_id = $1 ORDER BY created_at DESC LIMIT 1`,
    [projectId],
  );
}

/** Records a confirmed authorisation. */
export async function insertAuthorisation(
  v: {
    projectId: string;
    approverName: string;
    approverEmail: string | null;
    environment: string;
    validFrom: string;
    validTo: string;
    scopeNote: string;
    createdBy: string;
  },
  db?: Db,
): Promise<void> {
  await query(
    `INSERT INTO authorisations (project_id, approver_name, approver_email, environment, valid_from, valid_to, scope_note, confirmed, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,true,$8)`,
    [
      v.projectId,
      v.approverName,
      v.approverEmail,
      v.environment,
      v.validFrom,
      v.validTo,
      v.scopeNote,
      v.createdBy,
    ],
    db,
  );
}

/** The authorisation a campaign ran under (dates as stored), for its report. */
export async function findCampaignAuthorisation(
  campaignId: string,
): Promise<Record<string, unknown> | null> {
  return queryOne(
    `SELECT a.approver_name, a.approver_email, a.environment, a.valid_from, a.valid_to, a.scope_note
     FROM authorisations a JOIN campaigns c ON c.authorisation_id = a.id WHERE c.id = $1`,
    [campaignId],
  );
}
