/**
 * Read-layer configuration (S10b). Screens take these from here, never as literals. The
 * competitor limit is not here: it is per workspace (`workspace.competitor_limit`).
 */

/** A competitor whose latest scan finished longer ago than this reads `Stale`. */
export const STALE_AFTER_HOURS = 36;

/** The window of the "Changes 7d" KPI and the activity panel. */
export const CHANGES_WINDOW_DAYS = 7;

/** The most lines the dashboard's activity panel shows. */
export const ACTIVITY_LIMIT = 20;
