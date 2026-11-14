/**
 * pnpm exec tsx scripts/probe/cli.ts refetch   live: re-fetch every ssr/endpoint verdict, save the report
 * pnpm exec tsx scripts/probe/cli.ts check     offline: verdicts complete and the saved report passed
 *
 * Both run inside `pnpm verify:s02`; the full `pnpm verify` runs only `check`.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { probeRequestsSchema, refetchAll } from './refetch.ts';
import { checkProbe, parseVerdicts } from './verdicts.ts';

const PROBE_DIR = fileURLToPath(new URL('../../fixtures/probe/', import.meta.url));
const VERDICTS_PATH = `${PROBE_DIR}verdicts.md`;
const REQUESTS_PATH = `${PROBE_DIR}requests.json`;
const REPORT_PATH = `${PROBE_DIR}refetch-report.json`;
/** Seconds between requests: a burst would measure the rate limiter, not readability. */
const SPACING_MS = 4_000;

const readJson = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8')) as unknown;
const requests = () => probeRequestsSchema.parse(readJson(REQUESTS_PATH));

async function refetch(): Promise<number> {
  const list = requests();
  console.log(`re-fetching ${list.length} requests, ${SPACING_MS / 1000} s apart`);
  const report = await refetchAll(list, SPACING_MS);
  writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
  for (const r of report.results) {
    console.log(`  ${r.ok ? 'OK  ' : 'FAIL'}  ${r.site} ${r.level}  HTTP ${r.status}  ${r.detail}`);
  }
  const failed = report.results.filter((r) => !r.ok).length;
  console.log(failed === 0 ? 'all re-fetches passed' : `${failed} re-fetch(es) failed`);
  if (failed > 0)
    console.log('hint: run from Armenia with any VPN off; a site may also have changed');
  return failed === 0 ? 0 : 1;
}

function check(): number {
  const report = existsSync(REPORT_PATH) ? readJson(REPORT_PATH) : undefined;
  const errors = checkProbe(parseVerdicts(readFileSync(VERDICTS_PATH, 'utf8')), requests(), report);
  if (errors.length === 0) {
    console.log('probe check: verdicts complete, headline matches, every re-fetch passed');
    return 0;
  }
  console.log('probe check failed:');
  for (const e of errors) console.log(`  - ${e}`);
  return 1;
}

const command = process.argv[2];
if (command === 'refetch') process.exit(await refetch());
else if (command === 'check') process.exit(check());
else {
  console.error('usage: tsx scripts/probe/cli.ts refetch|check');
  process.exit(2);
}
