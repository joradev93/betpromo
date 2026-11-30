import { beforeEach, describe, expect, it, vi } from 'vitest';

// No database in a unit test: the pool is a spy, so a call to it is seen and nothing connects.
const { dbPool } = vi.hoisted(() => ({ dbPool: vi.fn() }));
vi.mock('@/lib/db.ts', () => ({ dbPool }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

const { decideMatchAction } = await import('./actions.ts');

describe('decideMatchAction input checks', () => {
  beforeEach(() => {
    dbPool.mockClear();
  });

  it.each([
    ['a non-integer id', 1.5, 'confirmed', /not a change id/],
    ['id 0', 0, 'confirmed', /not a change id/],
    ['a negative id', -3, 'rejected', /not a change id/],
    ['an unknown decision', 7, 'maybe', /not a decision/],
  ])('throws for %s before reaching the database', async (_case, id, decision, message) => {
    await expect(
      decideMatchAction(id, decision as Parameters<typeof decideMatchAction>[1]),
    ).rejects.toThrow(message);
    expect(dbPool).not.toHaveBeenCalled();
  });

  it('reaches the pool with a valid id and decision (the spy sees calls)', async () => {
    dbPool.mockReturnValueOnce({ connect: () => Promise.reject(new Error('no database here')) });
    await expect(decideMatchAction(7, 'rejected')).rejects.toThrow('no database here');
    expect(dbPool).toHaveBeenCalledTimes(1);
  });
});
