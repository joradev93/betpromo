/**
 * Server only (it reads a file). The repo-root `.env` holds the settings of both apps; the worker
 * loads all of it (serve.ts). `next dev` / `next start` run in `apps/web` and read only that
 * folder's `.env*` files, so a scan limit set in the root `.env` would reach the worker (which
 * enforces it) but not the web app (which shows it and refuses a start with it).
 *
 * `loadRootEnv` closes that gap: at server start (next.config.ts) it copies the `BETPROMO_*` keys
 * of the root `.env` into the environment. It also copies `ANTHROPIC_API_KEY`, and no other key
 * (owner decision C8, 2026-12-01): the chat route runs on the web server and calls the model
 * there, so the web server needs the key. The key stays on the server: it is read only in
 * `server-only` modules, never logged and never sent to the browser. It never overwrites a
 * variable already set (the shell, the e2e servers). No `import.meta`: next.config.ts loads this
 * file through its own require hook. Only next.config.ts imports it: in a server bundle its file
 * reads would make Next trace the whole project.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { repoRoot } from './repo-root.ts';

const PREFIX = 'BETPROMO_';
const API_KEY = 'ANTHROPIC_API_KEY';

export function rootEnvPath(): string {
  return join(repoRoot(), '.env');
}

export function loadRootEnv(
  path: string = rootEnvPath(),
  env: Record<string, string | undefined> = process.env,
): void {
  if (!existsSync(path)) return;
  const parsed = parseEnv(readFileSync(path, 'utf8'));
  for (const [key, value] of Object.entries(parsed)) {
    if (
      (key.startsWith(PREFIX) || key === API_KEY) &&
      value !== undefined &&
      env[key] === undefined
    )
      env[key] = value;
  }
}
