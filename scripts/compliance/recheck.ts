/**
 * `pnpm compliance:recheck`: re-checks every own promotion whose stored compliance result is
 * missing or was made under another ruleset or other jurisdictions. No judge: rules that need the
 * model stay unassessed here. Prints `checked N`.
 */
import pg from 'pg';
import { databaseUrl } from '../../db/config.ts';
import { recheckStale } from '../../apps/web/src/data/compliance-store.ts';
import { currentRuleset } from '../../apps/web/src/data/ruleset.ts';

const client = new pg.Client({ connectionString: databaseUrl() });
await client.connect();
try {
  const { checked } = await recheckStale(client, {
    ruleset: currentRuleset(),
    today: new Date().toISOString().slice(0, 10),
  });
  console.log(`checked ${checked}`);
} finally {
  await client.end();
}
