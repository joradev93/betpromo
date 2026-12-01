/// <reference lib="dom" />
import type { Page } from '@playwright/test';
import type { RunState } from '../../apps/extension/src/messages.ts';

/**
 * A stand-in for the Chrome extension, injected as `window.__betpromoExtension` (the bridge in
 * apps/web/src/lib/extension-bridge.ts uses it when present). The test controls what it answers.
 * The extension exists for Google Chrome only, so the page also reads as Google Chrome
 * (Playwright's Chromium names itself "Chromium" in `navigator.userAgentData`).
 */
export interface DoubleScript {
  /** When false the double answers `undefined` to every message, like a missing extension. */
  readonly installed: boolean;
  /** Keyed by the URL passed to `recon`. Each `recon_status` returns the next state, then repeats the last. */
  readonly runs: Readonly<Record<string, readonly RunState[]>>;
  /**
   * URLs whose last state waits for the test: until `releaseRecon(page, url)` the double repeats
   * the state before it, so a test can look at a site while it is still being learned.
   */
  readonly hold?: readonly string[];
}

export async function installExtensionDouble(page: Page, script: DoubleScript): Promise<void> {
  await page.addInitScript((s: DoubleScript) => {
    Object.defineProperty(navigator, 'userAgentData', {
      get: () => ({ brands: [{ brand: 'Google Chrome' }, { brand: 'Chromium' }] }),
    });
    interface Double {
      installed: boolean;
      cursor: Record<string, number>;
      byRun: Record<string, string>;
      pings: number;
      recons: string[];
      released: string[];
    }
    const state: Double = {
      installed: s.installed,
      cursor: {},
      byRun: {},
      pings: 0,
      recons: [],
      released: [],
    };
    let counter = 0;
    const w = window as unknown as {
      __betpromoExtensionState: Double;
      __betpromoExtension: unknown;
    };
    w.__betpromoExtensionState = state;
    w.__betpromoExtension = {
      send: (message: { type?: string; url?: string; run_id?: string }): Promise<unknown> => {
        if (message.type === 'ping') state.pings += 1;
        if (!state.installed) return Promise.resolve(undefined);
        if (message.type === 'ping')
          return Promise.resolve({ type: 'pong', version: '0.0.0-double' });
        if (message.type === 'recon' && typeof message.url === 'string') {
          counter += 1;
          state.recons.push(message.url);
          const runId = `double-run-${counter}`;
          state.byRun[runId] = message.url;
          state.cursor[runId] = 0;
          return Promise.resolve({ type: 'recon_started', run_id: runId });
        }
        if (message.type === 'recon_status' && typeof message.run_id === 'string') {
          const url = state.byRun[message.run_id];
          const states = url === undefined ? undefined : s.runs[url];
          if (url === undefined || states === undefined || states.length === 0)
            return Promise.resolve({ type: 'error', reason: 'unknown' });
          const last = states.length - 1;
          const next = Math.min(state.cursor[message.run_id] ?? 0, last);
          state.cursor[message.run_id] = next + 1;
          const held =
            next === last && (s.hold ?? []).includes(url) && !state.released.includes(url);
          const at = held ? Math.max(0, last - 1) : next;
          return Promise.resolve({ type: 'recon_status', ...states[at] });
        }
        return Promise.resolve({ type: 'error', reason: 'unknown' });
      },
    };
  }, script);
}

/** Flips the double on or off in the page that is already open. */
export async function setInstalled(page: Page, installed: boolean): Promise<void> {
  await page.evaluate((value: boolean) => {
    const w = window as unknown as { __betpromoExtensionState?: { installed: boolean } };
    if (w.__betpromoExtensionState !== undefined) w.__betpromoExtensionState.installed = value;
  }, installed);
}

/** Lets a held run (`DoubleScript.hold`) reach its last state on the next `recon_status`. */
export async function releaseRecon(page: Page, url: string): Promise<void> {
  await page.evaluate((u: string) => {
    const w = window as unknown as { __betpromoExtensionState?: { released: string[] } };
    w.__betpromoExtensionState?.released.push(u);
  }, url);
}

/**
 * What the page asked the double since the last navigation: how many pings (answered or not) and
 * the URL of every `recon` it started.
 */
export async function doubleCalls(
  page: Page,
): Promise<{ readonly pings: number; readonly recons: readonly string[] }> {
  return page.evaluate(() => {
    const w = window as unknown as {
      __betpromoExtensionState?: { pings: number; recons: string[] };
    };
    const state = w.__betpromoExtensionState;
    if (state === undefined) throw new Error('the extension double is not installed');
    return { pings: state.pings, recons: [...state.recons] };
  });
}
