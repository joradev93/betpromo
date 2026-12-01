import { fileURLToPath } from 'node:url';
import type { ScanLimits } from '../../apps/worker/src/manual/limits.ts';

/**
 * Where the S10f suite's servers live (playwright.config.ts, project `scan`): the web app's scan
 * server, the test-only scan worker's control port (apps/worker/src/test/serve-fake.ts) and their
 * uploads dir. A light module, so the Playwright config can import it.
 */
export const SCAN_PORT = 3103;
export const SCAN_BASE_URL = `http://localhost:${String(SCAN_PORT)}`;
export const WORKER_CONTROL_PORT = 4103;
export const WORKER_CONTROL_URL = `http://127.0.0.1:${String(WORKER_CONTROL_PORT)}`;

/** The uploads dir of the scan server and the worker (`BETPROMO_UPLOADS_DIR`). */
export const SCAN_UPLOADS = fileURLToPath(
  new URL('../../test-results/scan-uploads', import.meta.url),
);

/** The scan server's limits: the defaults (M3), set explicitly so the shell cannot change them. */
export const LIMITS: ScanLimits = { runUsd: 5, monthUsd: 10, modelCalls: 150 };
export const LIMITS_ENV = {
  BETPROMO_SCAN_RUN_LIMIT_USD: String(LIMITS.runUsd),
  BETPROMO_SCAN_MONTH_LIMIT_USD: String(LIMITS.monthUsd),
  BETPROMO_SCAN_MAX_MODEL_CALLS: String(LIMITS.modelCalls),
} as const;
