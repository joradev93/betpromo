import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { browserSupport, detectExtension } from './detect.ts';

describe('browserSupport (decision 7: Chrome only)', () => {
  it('accepts Google Chrome', () => {
    expect(
      browserSupport({
        userAgent: 'Mozilla/5.0 Chrome/131.0.0.0 Safari/537.36',
        userAgentData: {
          brands: [{ brand: 'Chromium' }, { brand: 'Google Chrome' }, { brand: 'Not_A Brand' }],
        },
      }),
    ).toBe('chrome');
  });

  it('refuses Edge, Brave, Opera and Firefox', () => {
    expect(
      browserSupport({
        userAgent: 'Mozilla/5.0 Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
        userAgentData: { brands: [{ brand: 'Microsoft Edge' }, { brand: 'Chromium' }] },
      }),
    ).toBe('not_chrome');
    expect(browserSupport({ userAgent: 'Mozilla/5.0 Chrome/131.0.0.0 Safari/537.36 Brave' })).toBe(
      'not_chrome',
    );
    expect(
      browserSupport({ userAgent: 'Mozilla/5.0 Chrome/131.0.0.0 Safari/537.36 OPR/115.0' }),
    ).toBe('not_chrome');
    expect(
      browserSupport({ userAgent: 'Mozilla/5.0 (Macintosh) Gecko/20100101 Firefox/132.0' }),
    ).toBe('not_chrome');
  });

  it('reads the user agent when brands are not available', () => {
    expect(browserSupport({ userAgent: 'Mozilla/5.0 Chrome/131.0.0.0 Safari/537.36' })).toBe(
      'chrome',
    );
  });
});

describe('detectExtension', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('says missing when the page cannot talk to extensions at all', async () => {
    await expect(detectExtension(undefined, 'id')).resolves.toEqual({ state: 'missing' });
  });

  it('says missing after the timeout when nothing answers', async () => {
    const pending = detectExtension(() => undefined, 'id', 1500);
    await vi.advanceTimersByTimeAsync(1500);
    await expect(pending).resolves.toEqual({ state: 'missing' });
  });

  it('says installed, with the version, when the extension answers pong', async () => {
    const sent: unknown[] = [];
    const result = await detectExtension((id, message, reply) => {
      sent.push([id, message]);
      reply({ type: 'pong', version: '0.0.0' });
    }, 'cdojlkamdiiglgiphkdcfdepddabhcgi');
    expect(result).toEqual({ state: 'installed', version: '0.0.0' });
    expect(sent).toEqual([['cdojlkamdiiglgiphkdcfdepddabhcgi', { type: 'ping' }]]);
  });

  it('says missing when Chrome reports no receiver (the reply is undefined)', async () => {
    await expect(detectExtension((_id, _m, reply) => reply(undefined), 'id')).resolves.toEqual({
      state: 'missing',
    });
  });
});
