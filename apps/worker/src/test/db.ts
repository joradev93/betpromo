/**
 * A fresh, migrated database per integration test file (AGENTS.md test policy: real Postgres,
 * no mocks of our own code). Each file passes its own name, so files never share rows.
 */
import pg from 'pg';
import { MIGRATIONS_DIR, databaseUrl } from '../../../../db/config.ts';
import { migrate } from '../../../../db/migrate.ts';

function urlFor(database: string): string {
  const url = new URL(databaseUrl());
  url.pathname = `/${database}`;
  return url.toString();
}

async function withAdmin<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const admin = new pg.Client({ connectionString: databaseUrl() });
  await admin.connect();
  try {
    return await fn(admin);
  } finally {
    await admin.end();
  }
}

export async function freshDatabase(
  name: string,
): Promise<{ client: pg.Client; connect(): Promise<pg.Client>; drop(): Promise<void> }> {
  if (!/^betpromo_(s08|s09|s10b|s10c|s10d|s10f|s10g|s10h)_[a-z0-9_]+$/.test(name))
    throw new Error(`bad test database name ${name}`);
  await withAdmin(async (admin) => {
    await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${name}`);
  });
  const client = new pg.Client({ connectionString: urlFor(name) });
  await client.connect();
  await migrate(client, MIGRATIONS_DIR);
  return {
    client,
    /** Another session on the same database (the caller ends it; drop ends it too). */
    connect: async () => {
      const other = new pg.Client({ connectionString: urlFor(name) });
      await other.connect();
      return other;
    },
    drop: async () => {
      await client.end();
      await withAdmin((admin) => admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`));
    },
  };
}
