import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { MIGRATIONS_DIR, databaseUrl } from './config.ts';
import { migrate } from './migrate.ts';

export const E2E_DATABASE = 'betpromo_e2e';
/** Onboarding specs start from an empty database (no account, no workspace). */
export const E2E_ONBOARDING_DATABASE = 'betpromo_e2e_onboarding';
/** The S10f manual scan suite: its own web server and the test-only scan worker read it. */
export const E2E_SCAN_DATABASE = 'betpromo_e2e_scan';

/** The configured database URL, pointed at a separate e2e database. */
export function e2eDatabaseUrl(database: string = E2E_DATABASE): string {
  const url = new URL(databaseUrl());
  url.pathname = `/${database}`;
  return url.toString();
}

/** Creates the e2e database if it is missing, then applies pending migrations. */
export async function prepareE2eDatabase(
  database: string = E2E_DATABASE,
): Promise<{ applied: readonly string[] }> {
  const admin = new pg.Client({ connectionString: databaseUrl() });
  await admin.connect();
  try {
    const { rowCount } = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [
      database,
    ]);
    if (rowCount === 0) await admin.query(`CREATE DATABASE ${database}`);
  } finally {
    await admin.end();
  }
  const client = new pg.Client({ connectionString: e2eDatabaseUrl(database) });
  await client.connect();
  try {
    return await migrate(client, MIGRATIONS_DIR);
  } finally {
    await client.end();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const database of [E2E_DATABASE, E2E_ONBOARDING_DATABASE, E2E_SCAN_DATABASE]) {
    const { applied } = await prepareE2eDatabase(database);
    console.log(`e2e database ${database}: migrations applied: ${applied.length}`);
  }
}
