/**
 * Manual scan limits (spec §6.5). Read by the web app (dialog, start refusal) and the worker
 * (enforcement), so: relative imports only, no Playwright, no @betpromo/parser, no worker index.
 */
export interface ScanLimits {
  readonly runUsd: number;
  readonly monthUsd: number;
  readonly modelCalls: number;
}

function positive(raw: string | undefined, fallback: number, whole = false): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  if (whole && !Number.isInteger(n)) return fallback;
  return n;
}

export function scanLimits(
  env: Readonly<Record<string, string | undefined>> = process.env,
): ScanLimits {
  return {
    runUsd: positive(env['BETPROMO_SCAN_RUN_LIMIT_USD'], 5),
    monthUsd: positive(env['BETPROMO_SCAN_MONTH_LIMIT_USD'], 10),
    modelCalls: positive(env['BETPROMO_SCAN_MAX_MODEL_CALLS'], 150, true),
  };
}
