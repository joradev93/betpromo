/**
 * The nightly schedule (S08): each competitor's scan starts at its own time inside the night
 * window, so one night's competitors are spread over hours, not started together. Deterministic:
 * the same targets on the same night get the same plan.
 */

/** Local time of the machine the worker runs on, start inclusive. */
export const NIGHT_WINDOW = { startHour: 2, endHour: 5 } as const;

export interface PlannedScan {
  readonly competitor_id: string;
  /** ISO timestamp; the job is not started before it. */
  readonly run_after: string;
}

/**
 * @param night the local date of the night, YYYY-MM-DD
 * @param tzOffsetMinutes the worker's offset from UTC (Armenia: +240)
 */
export function nightPlan(
  night: string,
  targets: readonly string[],
  tzOffsetMinutes: number,
): PlannedScan[] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(night);
  if (m === null) throw new Error(`night must be YYYY-MM-DD, got "${night}"`);
  const start =
    Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), NIGHT_WINDOW.startHour) -
    tzOffsetMinutes * 60_000;
  const windowMs = (NIGHT_WINDOW.endHour - NIGHT_WINDOW.startHour) * 3_600_000;
  const sorted = [...targets].sort();
  return sorted.map((competitor_id, i) => ({
    competitor_id,
    run_after: new Date(start + Math.floor((i * windowMs) / sorted.length)).toISOString(),
  }));
}
