import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { E2E_ONBOARDING_DATABASE, e2eDatabaseUrl } from '../../db/e2e.ts';

/**
 * The S10d suite's own database (`betpromo_e2e_onboarding`, served on port 3101). It belongs to
 * S10d only, so a reset may empty the account tables too: the other suites never read it.
 */
const ONBOARDING_TABLES = [
  'users',
  'sessions',
  'workspace',
  'own_sources',
  'competitor_learning',
  'scan_targets',
  'site_manifests',
  // Written by the capture seeds (e2e/s10d/seed.ts).
  'scan_jobs',
  'scan_runs',
  'promotion_changes',
  'competitor_promotions',
  'competitor_pages',
] as const;

/** The uploads dir of the onboarding web server (`BETPROMO_UPLOADS_DIR`, playwright.config.ts). */
export const ONBOARDING_UPLOADS = fileURLToPath(
  new URL('../../test-results/onboarding-uploads', import.meta.url),
);

export async function withOnboardingDatabase<T>(fn: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: e2eDatabaseUrl(E2E_ONBOARDING_DATABASE) });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

/** No account, no session, no workspace: sign-up is open again. */
export async function resetOnboardingDatabase(): Promise<void> {
  await withOnboardingDatabase(async (client) => {
    await client.query(`TRUNCATE ${ONBOARDING_TABLES.join(', ')}`);
  });
}

/** Ends every session on the server side; browsers keep their now stale cookies. */
export async function deleteAllSessions(): Promise<void> {
  await withOnboardingDatabase(async (client) => {
    await client.query('DELETE FROM sessions');
  });
}

/** The tables the onboarding create writes, and the queue it must never write (owner decision O3). */
export type ProjectTable =
  'workspace' | 'own_sources' | 'scan_targets' | 'competitor_learning' | 'scan_jobs';

/** Row counts of the project tables, read straight from the database. */
export async function projectRowCounts(): Promise<Record<ProjectTable, number>> {
  return withOnboardingDatabase(async (client) => {
    const { rows } = await client.query<Record<ProjectTable, number>>(
      `SELECT (SELECT count(*) FROM workspace)::int AS workspace,
              (SELECT count(*) FROM own_sources)::int AS own_sources,
              (SELECT count(*) FROM scan_targets)::int AS scan_targets,
              (SELECT count(*) FROM competitor_learning)::int AS competitor_learning,
              (SELECT count(*) FROM scan_jobs)::int AS scan_jobs`,
    );
    const [counts] = rows;
    if (counts === undefined) throw new Error('no row counts');
    return counts;
  });
}

/** The stored learning failure of the competitor with this domain; null when none. */
export async function learningFailure(domain: string): Promise<string | null> {
  return withOnboardingDatabase(async (client) => {
    const { rows } = await client.query<{ last_failure: string | null }>(
      `SELECT l.last_failure FROM competitor_learning l
         JOIN scan_targets t ON t.competitor_id = l.competitor_id
        WHERE t.domain = $1`,
      [domain],
    );
    const [row] = rows;
    if (row === undefined) throw new Error(`no learning row for ${domain}`);
    return row.last_failure;
  });
}
