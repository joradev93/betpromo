import pg from 'pg';
import { MIGRATIONS_DIR, databaseUrl } from './config.ts';
import { migrate } from './migrate.ts';

const client = new pg.Client({ connectionString: databaseUrl() });
await client.connect();
try {
  const { applied, alreadyApplied } = await migrate(client, MIGRATIONS_DIR);
  console.log(`Migrations applied: ${applied.length}, already applied: ${alreadyApplied.length}`);
  for (const name of applied) console.log(`  + ${name}`);
} finally {
  await client.end();
}
