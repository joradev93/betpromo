import { readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url));

const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  '.idea',
  '.next',
  'dist',
  'coverage',
  'test-results',
  'playwright-report',
  // Agent worktrees (full copies of this repo) and local tool settings, not this checkout's source.
  '.claude',
  // Prose and frozen data, not source code.
  'docs',
  'fixtures',
  // Git-ignored worker diagnosis logs (apps/worker/src/manual/parse-debug.ts): recorded model
  // answers, not source.
  'logs',
]);

const SOURCE_EXT = /\.(?:[cm]?[jt]sx?|json|ya?ml|sql)$/;

/** Every source file in the repository, as a POSIX path relative to the repo root. */
export function sourceFiles(root: string = REPO_ROOT): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) walk(join(dir, entry.name));
      } else if (SOURCE_EXT.test(entry.name) && entry.name !== 'pnpm-lock.yaml') {
        out.push(relative(root, join(dir, entry.name)).split(sep).join('/'));
      }
    }
  };
  walk(root);
  return out.sort();
}

export function isTestFile(path: string): boolean {
  return /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(path) || path.startsWith('e2e/');
}
