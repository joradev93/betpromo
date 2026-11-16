import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MIGRATIONS_DIR, databaseUrl } from '../../../db/config.ts';
import { migrate } from '../../../db/migrate.ts';
import { applyScan, emptyState } from './engine.ts';
import { loadState, saveState } from './store.ts';
import { ODDS_BOOST, makePromotion } from './test-support.ts';
import type { CompetitorState, Scan } from './types.ts';

const TEST_DB = 'betpromo_s04_identity';

function urlFor(database: string): string {
  const url = new URL(databaseUrl());
  url.pathname = `/${database}`;
  return url.toString();
}

async function withAdmin<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const admin = new pg.Client({ connectionString: databaseUrl() });
  await admin.connect();
  try {
    return await fn(admin);
  } finally {
    await admin.end();
  }
}

const friday = makePromotion({
  name: 'Friday Boost',
  components: [{ ...ODDS_BOOST, fields: { max_stake: 10 } }],
  fields: { currency: 'AMD' },
});

const scanOf = (competitor: string, cards: readonly string[], day: number): Scan => ({
  competitor_id: competitor,
  scanned_at: `2026-11-${String(day)}T02:00:00.000Z`,
  complete: true,
  pages: [
    {
      url: 'https://x.am/promotions',
      kind: 'list',
      text_hash: cards.join('|'),
      observations: cards.map((name) => ({ kind: 'listed', listed: { name } })),
    },
    {
      url: 'https://x.am/friday',
      kind: 'item',
      text_hash: 'friday',
      observations: [{ kind: 'parsed', promotion: friday }],
    },
  ],
});

function states(competitor: string, ...cardSets: (readonly string[])[]): CompetitorState[] {
  let n = 0;
  const newId = () => `${competitor}-${String((n += 1))}`;
  let state = emptyState(competitor);
  return cardSets.map((cards, i) => {
    state = applyScan(state, scanOf(competitor, cards, 16 + i), newId).state;
    return state;
  });
}

describe('identity store (Postgres)', () => {
  let client: pg.Client;

  beforeAll(async () => {
    await withAdmin(async (admin) => {
      await admin.query(`DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE)`);
      await admin.query(`CREATE DATABASE ${TEST_DB}`);
    });
    client = new pg.Client({ connectionString: urlFor(TEST_DB) });
    await client.connect();
    await migrate(client, MIGRATIONS_DIR);
  });

  afterAll(async () => {
    await client.end();
    await withAdmin((admin) => admin.query(`DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE)`));
  });

  it('loads an empty state for an unknown competitor', async () => {
    expect(await loadState(client, 'nobody')).toEqual(emptyState('nobody'));
  });

  it('saves and loads a state with a list-only, a parsed and a pending_removal promotion', async () => {
    const [, second] = states('a', ['A one', 'B two'], ['A one']);
    expect(second?.promotions.map((p) => p.status)).toContain('pending_removal');
    if (second === undefined) throw new Error('no state');
    await saveState(client, second);
    expect(await loadState(client, 'a')).toEqual(second);
  });

  it('round-trips an open provisional match (the record before the match)', () => {
    return (async () => {
      let n = 0;
      const newId = () => `c-${String((n += 1))}`;
      const list = (name: string, day: number): Scan => ({
        competitor_id: 'c',
        scanned_at: `2026-11-${String(day)}T02:00:00.000Z`,
        complete: true,
        pages: [
          {
            url: 'https://x.am/promotions',
            kind: 'list',
            text_hash: name,
            observations: [{ kind: 'listed', listed: { name } }],
          },
        ],
      });
      const first = applyScan(emptyState('c'), list('Weekend Sport Bonus', 16), newId);
      const second = applyScan(first.state, list('Weekend Casino Bonus', 17), newId);
      expect(second.state.promotions[0]?.provisional?.previous.name).toBe('Weekend Sport Bonus');
      await saveState(client, second.state);
      expect(await loadState(client, 'c')).toEqual(second.state);
    })();
  });

  it('drops an expired promotion and leaves other competitors untouched', async () => {
    const [other] = states('b', ['Other one']);
    if (other === undefined) throw new Error('no state');
    await saveState(client, other);
    const [, , third] = states('a', ['A one', 'B two'], ['A one'], ['A one']);
    if (third === undefined) throw new Error('no state');
    await saveState(client, third);
    expect((await loadState(client, 'a')).promotions.map((p) => p.name)).toEqual([
      'A one',
      'Friday Boost',
    ]);
    expect(await loadState(client, 'b')).toEqual(other);
  });
});
