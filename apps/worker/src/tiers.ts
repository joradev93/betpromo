/**
 * Fetching at a cascade tier, with demotion (S08). `ssr` and `endpoint` are the same plain HTTP
 * request and never start a browser (G7 threshold). A request that fails at its tier drops to the
 * next tier and the result says so; the caller records the demotion in resource health, so the
 * verdict is revocable, never set once.
 */
import type { Fetcher, RequestSpec, Tier } from '@betpromo/manifest';
import type { BrowserLauncher, BrowserSession } from './browser-fetcher.ts';
import type { Pacer } from './pacer.ts';
import { pacedFetcher } from './pacer.ts';

/**
 * The tier a failed request drops to. `ssr` and `endpoint` go straight to `browser`: retrying the
 * same plain request cannot help, and finding a different endpoint is reconnaissance (S07).
 */
export const DEMOTION: Readonly<Record<Tier, Tier | undefined>> = {
  ssr: 'browser',
  endpoint: 'browser',
  browser: undefined,
};

export class TierFetchers {
  private session: Promise<BrowserSession> | undefined;
  private launched = 0;

  /** With a pacer, every request of every tier waits for its host's turn. */
  constructor(
    private readonly http: Fetcher,
    private readonly launch: BrowserLauncher,
    private readonly pacer?: Pacer,
  ) {}

  /** Browsers started so far in this run (0 for a run of only `ssr` and `endpoint` resources). */
  get launches(): number {
    return this.launched;
  }

  at(tier: Tier): Fetcher {
    const fetcher: Fetcher =
      tier === 'browser' ? async (req) => (await this.browser()).fetch(req) : this.http;
    return this.pacer === undefined ? fetcher : pacedFetcher(fetcher, this.pacer);
  }

  async close(): Promise<void> {
    const session = this.session;
    this.session = undefined;
    if (session === undefined) return;
    try {
      await (await session).close();
    } catch {
      // A browser that never started has nothing to close.
    }
  }

  /** Started on the first browser request only, then reused; a failed start is not retried. */
  private browser(): Promise<BrowserSession> {
    if (this.session === undefined) {
      this.launched += 1;
      this.session = this.launch();
    }
    return this.session;
  }
}

export type TierResult =
  | {
      readonly ok: true;
      readonly tier: Tier;
      readonly demoted: boolean;
      readonly body: string;
      /** The final URL after redirects, when the fetcher tells it. */
      readonly url?: string;
    }
  | { readonly ok: false; readonly errors: readonly string[] };

/**
 * Fetches `req` at `tier`, demoting on failure. `accept` returns why a loaded response is still
 * unusable (a block page, an empty body), or undefined. `stop` returns why a response fails at
 * every tier (an item page sent to the home page: a browser lands there too); it is checked
 * first, and the cascade ends without a demotion.
 */
export async function fetchAt(
  fetchers: TierFetchers,
  tier: Tier,
  req: RequestSpec,
  accept: (res: { readonly status: number; readonly body: string }) => string | undefined,
  stop?: (res: { readonly status: number; readonly url?: string }) => string | undefined,
): Promise<TierResult> {
  const errors: string[] = [];
  for (let t: Tier | undefined = tier, demoted = false; t !== undefined; t = DEMOTION[t]) {
    try {
      const res = await fetchers.at(t)(req);
      const final = stop?.(res);
      if (final !== undefined) return { ok: false, errors: [...errors, `${t}: ${final}`] };
      const reason = res.status >= 400 ? `HTTP ${String(res.status)}` : accept(res);
      if (reason === undefined) {
        return {
          ok: true,
          tier: t,
          demoted,
          body: res.body,
          ...(res.url === undefined ? {} : { url: res.url }),
        };
      }
      errors.push(`${t}: ${reason}`);
    } catch (e) {
      errors.push(`${t}: ${e instanceof Error ? e.message : String(e)}`);
    }
    demoted = true;
  }
  return { ok: false, errors };
}
