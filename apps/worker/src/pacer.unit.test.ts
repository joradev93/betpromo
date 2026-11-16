/**
 * Request spacing (S08 "Tests owed": assert on the scheduler, not on wall-clock timing). Every
 * assertion reads the fake clock's log; nothing here waits for real time.
 */
import { describe, expect, it } from 'vitest';
import { Pacer, REQUEST_SPACING_MS, fakeClock, pacedFetcher } from './pacer.ts';

const T0 = Date.UTC(2026, 10, 16, 2, 0, 0);

describe('Pacer', () => {
  it('spaces requests to one host by REQUEST_SPACING_MS', async () => {
    const clock = fakeClock(T0);
    const pacer = new Pacer(clock);
    await pacer.turn('a.test');
    await pacer.turn('a.test');
    await pacer.turn('a.test');
    expect(REQUEST_SPACING_MS).toBe(3000);
    expect(pacer.log).toEqual([
      { host: 'a.test', at: T0 },
      { host: 'a.test', at: T0 + 3000 },
      { host: 'a.test', at: T0 + 6000 },
    ]);
  });

  it('does not make one host wait for another', async () => {
    const clock = fakeClock(T0);
    const pacer = new Pacer(clock);
    await pacer.turn('a.test');
    await pacer.turn('b.test');
    expect(pacer.log).toEqual([
      { host: 'a.test', at: T0 },
      { host: 'b.test', at: T0 },
    ]);
    expect(clock.slept).toEqual([]);
  });

  it('does not sleep when the gap has already passed', async () => {
    const clock = fakeClock(T0);
    const pacer = new Pacer(clock);
    await pacer.turn('a.test');
    await clock.sleep(5000);
    await pacer.turn('a.test');
    expect(clock.slept).toEqual([5000]);
    expect(pacer.log.map((e) => e.at)).toEqual([T0, T0 + 5000]);
  });

  it('spaces requests fired at the same moment (never one burst)', async () => {
    const clock = fakeClock(T0);
    const pacer = new Pacer(clock);
    await Promise.all([pacer.turn('a.test'), pacer.turn('a.test'), pacer.turn('a.test')]);
    expect(pacer.log.map((e) => e.at)).toEqual([T0, T0 + 3000, T0 + 6000]);
  });
});

describe('pacedFetcher', () => {
  it('takes a turn on the request host before each request', async () => {
    const clock = fakeClock(T0);
    const pacer = new Pacer(clock);
    const sent: { url: string; at: number }[] = [];
    const fetch = pacedFetcher((r: { url: string }) => {
      sent.push({ url: r.url, at: clock.now() });
      return Promise.resolve({ status: 200, body: '' });
    }, pacer);
    await fetch({ url: 'https://a.test/list' });
    await fetch({ url: 'https://a.test/promo/1' });
    await fetch({ url: 'https://api.a.test/x' });
    expect(sent).toEqual([
      { url: 'https://a.test/list', at: T0 },
      { url: 'https://a.test/promo/1', at: T0 + 3000 },
      { url: 'https://api.a.test/x', at: T0 + 3000 },
    ]);
  });
});
