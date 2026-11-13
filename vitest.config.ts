import { defineConfig } from 'vitest/config';

/**
 * Three separately runnable test layers (AGENTS.md "Test policy").
 * File suffix decides the layer:
 *   *.unit.test.ts         pure functions, no network, no database
 *   *.integration.test.ts  real Postgres, no mocks of our own code
 *   *.corpus.test.ts       frozen fixtures, offline
 * End-to-end tests are Playwright, see playwright.config.ts.
 */
const exclude = ['**/node_modules/**', '**/dist/**', '**/.next/**', 'e2e/**'];

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          include: ['**/*.unit.test.ts'],
          exclude,
          environment: 'node',
        },
      },
      {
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
