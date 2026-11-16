/**
 * The corpus run answered by Claude Code subagents instead of the API (agent-client.ts). Free of
 * API cost; a proxy of `pnpm parse:corpus`, never the S03 acceptance (recording set `agent`).
 *
 *   pnpm parse:agent
 *       runs the real parser over every fixture. A model call with an answer in the exchange
 *       directory gets it; one without is written as a request file, and that fixture waits.
 *       Prints the request files still to answer (also in .superpowers/agent-run/pending.txt).
 *       Repeat after the agents answer: repair requests appear on later passes, exactly where the
 *       API run would make them. Done when nothing is pending; then `pnpm eval:corpus --set agent`.
 *   pnpm parse:agent --only <fixture-id>[,<fixture-id>…]
 *       the same for the named fixtures only; the other recordings are left as they are.
 */
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PendingRequest, fileClient } from './agent-client.ts';
import { loadFixtures } from './fixtures.ts';
import { runFixtures } from './live.ts';
import { RUNS_ROOT } from './recording.ts';

/** The exchange directory; AGENT_RUN_DIR names another one (a second run of the same requests). */
const ROOT =
  process.env['AGENT_RUN_DIR'] ??
  fileURLToPath(new URL('../../.superpowers/agent-run', import.meta.url));
const dirs = { requests: join(ROOT, 'requests'), replies: join(ROOT, 'replies') };
mkdirSync(ROOT, { recursive: true });
if (!existsSync(join(ROOT, '.gitignore'))) writeFileSync(join(ROOT, '.gitignore'), '*\n');

const loaded = loadFixtures();
if (loaded.problems.length > 0) {
  console.error(`fixture problems: ${loaded.problems.map((p) => p.id).join(', ')}`);
  process.exit(1);
}
const onlyAt = process.argv.indexOf('--only');
const only = onlyAt === -1 ? undefined : new Set((process.argv[onlyAt + 1] ?? '').split(','));
const fixtures =
  only === undefined ? loaded.fixtures : loaded.fixtures.filter((f) => only.has(f.id));
if (only !== undefined && fixtures.length !== only.size) {
  console.error(`--only: unknown fixture id in ${[...only].join(', ')}`);
  process.exit(1);
}

const client = fileClient(dirs);
const done: string[] = [];
const pending: { id: string; key: string }[] = [];
for (const f of fixtures) {
  try {
    await runFixtures([f], {
      client,
      root: RUNS_ROOT,
      set: 'agent',
      runKind: 'full',
      effort: 'medium',
      batch: false,
    });
    done.push(f.id);
  } catch (error) {
    if (!(error instanceof PendingRequest)) throw error;
    pending.push({ id: f.id, key: error.key });
  }
}

const invalid = readdirSync(dirs.replies).filter((n) => n.endsWith('.invalid.txt')).length;
const lines = pending.map((p) => `${join(dirs.requests, `${p.key}.md`)}\t${p.id}`);
writeFileSync(join(ROOT, 'pending.txt'), lines.length === 0 ? '' : `${lines.join('\n')}\n`);
console.log(
  `agent run: ${done.length} of ${fixtures.length} fixtures done, ${pending.length} pending`,
);
if (invalid > 0) console.log(`replies set aside for not following the schema so far: ${invalid}`);
for (const l of lines) console.log(`  ${l}`);
if (pending.length === 0) console.log('nothing pending — score with: pnpm eval:corpus --set agent');
