import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/**
 * Three separately runnable test layers (AGENTS.md "Test policy").
 * File suffix decides the layer:
 *   *.unit.test.ts(x)      pure functions and static React markup, no network, no database
 *   *.integration.test.ts  real Postgres, no mocks of our own code
 *   *.corpus.test.ts       frozen fixtures, offline
 * End-to-end tests are Playwright, see playwright.config.ts.
 */
// `.claude/` holds agent worktrees: full copies of this repo whose tests are not this checkout's.
const exclude = ['**/node_modules/**', '**/dist/**', '**/.next/**', 'e2e/**', '.claude/**'];

export default defineConfig({
  // React components are unit-tested with renderToStaticMarkup (apps/web, S10a).
  esbuild: { jsx: 'automatic' },
  // The web app's `@/` import alias (apps/web/tsconfig.json paths).
  // `server-only` throws outside a React Server Components build; tests load its no-op file.
  resolve: {
    alias: {
      '@/': fileURLToPath(new URL('./apps/web/src/', import.meta.url)),
      'server-only': fileURLToPath(
        new URL('./apps/web/node_modules/server-only/empty.js', import.meta.url),
      ),
    },
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['**/*.unit.test.{ts,tsx}'],
          exclude,
          environment: 'node',
        },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['**/*.integration.test.ts'],
          exclude,
          environment: 'node',
          // One shared Postgres: run files one after another in a single worker.
          pool: 'forks',
          poolOptions: { forks: { singleFork: true } },
          testTimeout: 30_000,
          hookTimeout: 30_000,
        },
      },
      {
        extends: true,
        test: {
          name: 'corpus',
          include: ['**/*.corpus.test.ts'],
          exclude,
          environment: 'node',
          // Offline: every outbound network path throws (tests/corpus/network.corpus.test.ts).
          setupFiles: ['tests/corpus/no-network.setup.ts'],
        },
      },
    ],
  },
});
