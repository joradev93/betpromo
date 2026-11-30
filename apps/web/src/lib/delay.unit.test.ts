import { afterEach, describe, expect, it, vi } from 'vitest';
import { awaitDelay } from './delay.ts';

afterEach(() => vi.useRealTimers());

describe('awaitDelay', () => {
  it.each([undefined, '0', 'abc'])('resolves at once for %s', async (delay) => {
    vi.useFakeTimers();
    const spy = vi.spyOn(globalThis, 'setTimeout');
    await awaitDelay(Promise.resolve(delay === undefined ? {} : { delay }));
    expect(spy).not.toHaveBeenCalled();
  });

  it('waits the given milliseconds', async () => {
    vi.useFakeTimers();
    let done = false;
    const p = awaitDelay(Promise.resolve({ delay: '500' })).then(() => (done = true));
    await vi.advanceTimersByTimeAsync(499);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await p;
    expect(done).toBe(true);
  });

  it('caps 9000 at 3000', async () => {
    vi.useFakeTimers();
    let done = false;
    const p = awaitDelay(Promise.resolve({ delay: '9000' })).then(() => (done = true));
    await vi.advanceTimersByTimeAsync(2999);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await p;
    expect(done).toBe(true);
  });
});
