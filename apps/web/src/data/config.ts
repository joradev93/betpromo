/**
 * Read-layer configuration (S10b). Screens take these from here, never as literals. The
 * competitor limit lives here only as the default before a workspace exists (onboarding and
 * the create validation); create copies it into `workspace.competitor_limit`, which is the
 * limit everywhere after that.
 */

/** The competitor limit before a workspace exists: `BETPROMO_COMPETITOR_LIMIT`, else 3. */
export function defaultCompetitorLimit(
  env: Readonly<Record<string, string | undefined>> = process.env,
): number {
  const raw = env['BETPROMO_COMPETITOR_LIMIT'];
  if (raw === undefined || !/^[1-9]\d*$/.test(raw.trim())) return 3;
  return Number(raw.trim());
}

/** A competitor whose latest scan finished longer ago than this reads `Stale`. */
export const STALE_AFTER_HOURS = 36;

/** The window of the "Changes 7d" KPI and the activity panel. */
export const CHANGES_WINDOW_DAYS = 7;

/** The most promotions the dashboard's activity panel shows. */
export const ACTIVITY_LIMIT = 20;
