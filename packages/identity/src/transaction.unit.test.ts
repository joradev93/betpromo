/** A failed transaction reports the error that broke it, not the error of its ROLLBACK. */
import type { ClientBase } from 'pg';
import { describe, expect, it } from 'vitest';
import { inTransaction } from './store.ts';

/** A stand-in for pg: records statements; `fail` names the statements that throw. */
function client(fail: Record<string, Error>): { db: ClientBase; sent: string[] } {
  const sent: string[] = [];
  const db = {
    query: (sql: string) => {
      sent.push(sql);
      const error = fail[sql];
      return error === undefined ? Promise.resolve({ rows: [] }) : Promise.reject(error);
    },
  } as unknown as ClientBase;
  return { db, sent };
}

describe('inTransaction', () => {
  it('commits when the work succeeds', async () => {
    const { db, sent } = client({});
    await expect(inTransaction(db, () => Promise.resolve(7))).resolves.toBe(7);
    expect(sent).toEqual(['BEGIN', 'COMMIT']);
  });

  it('rolls back and rethrows the work error', async () => {
    const { db, sent } = client({});
    await expect(
      inTransaction(db, () => Promise.reject(new Error('insert failed'))),
    ).rejects.toThrow('insert failed');
    expect(sent).toEqual(['BEGIN', 'ROLLBACK']);
  });

  it('a ROLLBACK that fails does not hide the error that broke the work (final review 12)', async () => {
    const { db } = client({ ROLLBACK: new Error('connection lost') });
    await expect(
      inTransaction(db, () => Promise.reject(new Error('insert failed'))),
    ).rejects.toThrow('insert failed');
  });
});
