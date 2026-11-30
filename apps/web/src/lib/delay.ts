/** The longest `?delay` a page waits, in milliseconds (plan ruling R9). */
const MAX_DELAY_MS = 3000;

/**
 * `?delay=<ms>` (at most 3000) waits before a page renders, so its loading state can be observed
 * in review and in e2e. A missing, zero or non-numeric value returns at once.
 */
export async function awaitDelay(
  searchParams: Promise<{ readonly delay?: string }>,
): Promise<void> {
  const { delay } = await searchParams;
  const ms = Number(delay);
  if (ms > 0) await new Promise((resolve) => setTimeout(resolve, Math.min(ms, MAX_DELAY_MS)));
}
