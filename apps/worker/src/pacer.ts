/**
 * Request spacing (S08): requests to one host are spread over time, never fired as one burst — a
 * burst measures the site's rate limiter, not the fetcher. The clock is injected, so the spacing
 * is asserted on the schedule, never on wall-clock timing.
 */

export interface Clock {
  /** Milliseconds since the epoch. */
  now(): number;
  sleep(ms: number): Promise<void>;
}

export const realClock: Clock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

/** A clock for tests: sleeping moves time forward at once and is recorded. */
export function fakeClock(start: number): Clock & { readonly slept: number[] } {
  let now = start;
  const slept: number[] = [];
  return {
    now: () => now,
    sleep: (ms) => {
      slept.push(ms);
      now += ms;
      return Promise.resolve();
    },
    slept,
  };
}

/** Minimum gap between two requests to one host (S02 practice: several seconds apart). */
export const REQUEST_SPACING_MS = 3000;

export class Pacer {
  readonly log: { host: string; at: number }[] = [];
  private readonly last = new Map<string, number>();
  private readonly queue = new Map<string, Promise<void>>();

  constructor(
    private readonly clock: Clock,
    private readonly spacingMs: number = REQUEST_SPACING_MS,
  ) {}

  /** Resolves when a request to `host` may be sent, and records it as sent. */
  turn(host: string): Promise<void> {
    // Turns on one host run one after another, so simultaneous callers are spaced too.
    const next = (this.queue.get(host) ?? Promise.resolve()).then(async () => {
      const last = this.last.get(host);
      if (last !== undefined) {
        const wait = last + this.spacingMs - this.clock.now();
        if (wait > 0) await this.clock.sleep(wait);
      }
      const at = this.clock.now();
      this.last.set(host, at);
      this.log.push({ host, at });
    });
    this.queue.set(host, next);
    return next;
  }
}

export function pacedFetcher<R extends { readonly url: string }, T>(
  fetch: (request: R) => Promise<T>,
  pacer: Pacer,
): (request: R) => Promise<T> {
  return async (request) => {
    await pacer.turn(new URL(request.url).host);
    return fetch(request);
  };
}
