import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { MIGRATIONS_DIR, databaseUrl } from './config.ts';
import { migrate } from './migrate.ts';

export const E2E_DATABASE = 'betpromo_e2e';

/** The configured database URL, pointed at the separate e2e database. */
export function e2eDatabaseUrl(): string {
  const url = new URL(databaseUrl());
  url.pathname = `/${E2E_DATABASE}`;
  return url.toString();
}

/** Creates the e2e database if it is missing, then applies pending migrations. */
export async function prepareE2eDatabase(): Promise<{ applied: readonly string[] }> {
  const admin = new pg.Client({ connectionString: databaseUrl() });
  await admin.connect();
  try {
    const { rowCount } = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [
      E2E_DATABASE,
    ]);
    if (rowCount === 0) await admin.query(`CREATE DATABASE ${E2E_DATABASE}`);
  } finally {
    await admin.end();
  }
  const client = new pg.Client({ connectionString: e2eDatabaseUrl() });
  await client.connect();
  try {
    return await migrate(client, MIGRATIONS_DIR);
  } finally {
    await client.end();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { applied } = await prepareE2eDatabase();
  console.log(`e2e database ${E2E_DATABASE}: migrations applied: ${applied.length}`);
}
