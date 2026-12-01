/**
 * pnpm worker:night [--night YYYY-MM-DD]
 *
 * Runs one night: every enabled scan target in its slot of the 02:00–05:00 local window, then
 * exits. Item pages whose text changed are parsed with the live model (ANTHROPIC_API_KEY, from
 * the git-ignored .env), so a run costs AI calls. Real sites are S08b (`pending`): do not point
 * this at them until the owner starts S08b (gates G6 and S03).
 */
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SCAN_PARSER_MODEL } from '@betpromo/domain';
import { anthropicClient } from '@betpromo/parser';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { databaseUrl } from '../../../db/config.ts';
import { playwrightLauncher } from './browser-fetcher.ts';
import { liveParser } from './live-parser.ts';
import { runNight } from './night.ts';
import { parserVersion } from './parser-version.ts';
import { realClock } from './pacer.ts';

const ENV = fileURLToPath(new URL('../../../.env', import.meta.url));
if (existsSync(ENV)) process.loadEnvFile(ENV);
if ((process.env['ANTHROPIC_API_KEY'] ?? '') === '') {
  console.error('ANTHROPIC_API_KEY is not set. Put it in .env (see .env.example).');
  process.exit(2);
}

const flag = process.argv.indexOf('--night');
const tzOffsetMinutes = -new Date().getTimezoneOffset();
const localToday = new Date(Date.now() + tzOffsetMinutes * 60_000).toISOString().slice(0, 10);
const night = flag === -1 ? localToday : (process.argv[flag + 1] ?? '');

const client = new pg.Client({ connectionString: databaseUrl() });
await client.connect();
try {
  // The manual scan's model too, so night and manual runs store comparable reads (S10f §6.6).
  const model = anthropicClient({ effort: 'medium', model: SCAN_PARSER_MODEL });
  const { runs } = await runNight(
    client,
    {
      clock: realClock,
      launcher: playwrightLauncher(),
      parserFor: (target) => liveParser(target, { client: model, capturedAt: night }),
      newId: randomUUID,
      tzOffsetMinutes,
      parserVersion: parserVersion(),
    },
    night,
  );
  for (const r of runs) {
    const detail =
      r.outcome === 'failed'
        ? r.error
        : r.outcome === 'incomplete'
          ? r.reasons.join('; ')
          : `${String(r.diffs.length)} diffs`;
    console.log(`${r.competitor_id}: ${r.outcome} — ${detail}`);
  }
  if (runs.length === 0) console.log(`night ${night}: nothing to scan`);
} finally {
  await client.end();
}
