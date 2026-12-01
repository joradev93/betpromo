/**
 * Server only. The repo root: the folder that holds `pnpm-workspace.yaml`, found by walking up from
 * the working directory (the web app runs in apps/web, the worker elsewhere). Its own module, so
 * the server bundle that needs it (uploads/store.ts) does not take in root-env.ts.
 */
import { existsSync } from 'node:fs';
import { dirname, join, parse } from 'node:path';

export function repoRoot(): string {
  let current = process.cwd();
  for (;;) {
    if (existsSync(join(current, 'pnpm-workspace.yaml'))) return current;
    const parent = dirname(current);
    if (parent === current || parse(current).root === current) return process.cwd();
    current = parent;
  }
}
