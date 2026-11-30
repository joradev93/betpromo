import { afterEach, describe, expect, it, vi } from 'vitest';
import { extensionBridge, ping, reconStatus, startRecon } from './extension-bridge.ts';
import type { Bridge } from './extension-bridge.ts';

function fakeWindow(bridge?: Bridge): Window {
  return (bridge === undefined ? {} : { __betpromoExtension: bridge }) as unknown as Window;
}

afterEach(() => vi.unstubAllGlobals());

describe('extension bridge', () => {
  it('pings true when the injected bridge answers pong', async () => {
    const bridge = extensionBridge(
      fakeWindow({ send: async () => ({ type: 'pong', version: '1.0.0' }) }),
    );
    expect(await ping(bridge)).toBe(true);
  });

  it('pings false with no extension and no chrome', async () => {
    expect(await ping(extensionBridge(fakeWindow()))).toBe(false);
  });

  it('resolves undefined during server rendering', async () => {
    vi.stubGlobal('window', undefined);
    expect(await extensionBridge().send({ type: 'ping' })).toBeUndefined();
  });

  it('uses chrome.runtime.sendMessage and treats lastError as no answer', async () => {
    const runtime: {
      lastError?: unknown;
      sendMessage: (id: string, m: unknown, cb: (r: unknown) => void) => void;
    } = {
      sendMessage: (_id, _m, cb) => cb({ type: 'pong', version: '2' }),
    };
    const win = { chrome: { runtime } } as unknown as Window;
    expect(await extensionBridge(win).send({ type: 'ping' })).toEqual({
      type: 'pong',
      version: '2',
    });
    runtime.sendMessage = (_id, _m, cb) => {
      runtime.lastError = { message: 'gone' };
      cb(undefined);
    };
    expect(await extensionBridge(win).send({ type: 'ping' })).toBeUndefined();
  });

  it('startRecon returns the run id', async () => {
    const bridge: Bridge = { send: async () => ({ type: 'recon_started', run_id: 'r1' }) };
    expect(await startRecon(bridge, 'https://a.com/p', ['casino'], 'http://x')).toBe('r1');
  });

  it('startRecon turns an error reply into { error }', async () => {
    const bridge: Bridge = { send: async () => ({ type: 'error', reason: 'busy' }) };
    expect(await startRecon(bridge, 'https://a.com/p', ['casino'], 'http://x')).toEqual({
      error: 'busy',
    });
  });

  it('startRecon reports a missing extension', async () => {
    const bridge: Bridge = { send: async () => undefined };
    const r = await startRecon(bridge, 'https://a.com/p', ['casino'], 'http://x');
    expect(r).toEqual({ error: 'The extension did not answer' });
  });

  it('reconStatus returns the run state, undefined otherwise', async () => {
    const running = { type: 'recon_status', state: 'running', log: ['a'] } as const;
    expect(await reconStatus({ send: async () => running }, 'r1')).toEqual({
      state: 'running',
      log: ['a'],
    });
    expect(await reconStatus({ send: async () => undefined }, 'r1')).toBeUndefined();
  });
});
