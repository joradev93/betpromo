/**
 * `pnpm compliance:recheck`: re-checks every own promotion, and every generated promotion, whose
 * stored compliance result is missing or was made under another ruleset or other jurisdictions.
 * No judge: rules that need the model stay unassessed here. Prints `checked N` and
 * `checked N generated`. Both re-checks run under the re-check lock with the ruleset loaded inside
 * it (`withLatestRuleset`), so a rule saved or a scan running meanwhile is never undone.
 */
import pg from 'pg';
import { databaseUrl } from '../../db/config.ts';
import { recheckStale } from '../../apps/web/src/data/compliance-store.ts';
import { recheckStaleGenerated } from '../../apps/web/src/data/generation-store.ts';
import { withLatestRuleset } from '../../apps/web/src/data/ruleset.ts';

const client = new pg.Client({ connectionString: databaseUrl() });
await client.connect();
try {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const { checked, generated } = await withLatestRuleset(client, async (ruleset) => ({
    ...(await recheckStale(client, { ruleset, today })),
    generated: await recheckStaleGenerated(client, { ruleset, today, now }),
  }));
  console.log(`checked ${checked}`);
  console.log(`checked ${generated.checked} generated`);
} finally {
  await client.end();
}
