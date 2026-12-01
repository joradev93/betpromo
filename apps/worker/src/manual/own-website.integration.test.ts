/**
 * S10f §6.3 step 1: the operator's own website is read through the identity engine under the
 * reserved id `own-website` and mirrored into `own_promotions` (source 'website'). It is never a
 * competitor: no `scan_targets` row, no `scan_runs` row. Real Postgres, a local site on 127.0.0.1.
 */
import { loadState } from '@betpromo/identity';
import { parseManifest, saveManifest } from '@betpromo/manifest';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Workspace } from '../../../web/src/data/workspace.ts';
import { playwrightLauncher } from '../browser-fetcher.ts';
import { fetcherFor } from '../egress.ts';
import { CompetitorBusy, withCompetitorLock } from '../lock.ts';
import { Pacer, fakeClock } from '../pacer.ts';
import { freshDatabase } from '../test/db.ts';
import type { SitePromo, TestSite } from '../test/site.ts';
import { promo, startTestSite } from '../test/site.ts';
import { TierFetchers } from '../tiers.ts';
import { OWN_WEBSITE_ID, ownWebsiteTarget, readOwnWebsite } from './own-website.ts';

let db: { client: pg.Client; connect(): Promise<pg.Client>; drop(): Promise<void> };
beforeAll(async () => {
  db = await freshDatabase('betpromo_s10f_own_website');
});
afterAll(async () => {
  await db.drop();
});
beforeEach(async () => {
  await db.client.query(
    `TRUNCATE own_promotions, competitor_promotions, competitor_pages, resource_health,
              site_manifests, scan_targets, scan_runs CASCADE`,
  );
});

const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
});

const CASH = promo('cash', 'Casino Cashback', 'casino');
const SPINS = promo('spins', 'Friday Spins', 'casino');
const BOOST = promo('boost', 'Friday Boost', 'sports');

const workspace: Workspace = {
  name: 'Acme',
  products: ['casino'],
  verticals: ['casino'],
  jurisdictions: ['UKGC'],
  competitorLimit: 3,
};

async function site(promos: readonly SitePromo[]): Promise<TestSite> {
  const s = await startTestSite(promos);
  closers.push(() => s.close());
  await saveManifest(db.client, parseManifest(s.manifest()), '2026-11-16T09:00:00.000Z');
  return s;
}

/** The website's `own_sources.id`: the `source_ref` of its own_promotions rows. */
const WEBSITE_SOURCE_ID = 'src-website-1';

let ids = 0;
const newId = (): string => `own-p${String((ids += 1))}`;

async function read(s: TestSite, at = Date.UTC(2026, 10, 30, 10)): Promise<{ complete: boolean }> {
  const clock = fakeClock(at);
  const fetchers = new TierFetchers(
    fetcherFor({ kind: 'direct' }, { allowLocal: true }),
    playwrightLauncher({ allowLocal: true }),
    new Pacer(clock),
  );
  closers.push(() => fetchers.close());
  return readOwnWebsite(
    db.client,
    { fetchers, parser: s.parser, clock, parserVersion: 'test-1', newId },
    ownWebsiteTarget(workspace, s.origin),
    WEBSITE_SOURCE_ID,
  );
}

async function ownRows(): Promise<{ id: string; source: string; name: string }[]> {
  const { rows } = await db.client.query<{ id: string; source: string; name: string }>(
    `SELECT id, source, promotion->>'name' AS name FROM own_promotions ORDER BY name`,
  );
  return rows;
}

describe('ownWebsiteTarget', () => {
  it('takes the domain from the URL, lower-case and without a leading www.', () => {
    expect(ownWebsiteTarget(workspace, 'https://WWW.Acme.Example/promotions')).toEqual({
      competitor_id: OWN_WEBSITE_ID,
      domain: 'acme.example',
      active_verticals: ['casino'],
      egress: { kind: 'direct' },
    });
  });
});

describe('readOwnWebsite', () => {
  it('own website promotions land in own_promotions, not in scan_runs or competitor screens', async () => {
    const s = await site([CASH]);
    const out = await read(s);
    expect(out.complete).toBe(true);
    const runs = await db.client.query('SELECT count(*)::int AS n FROM scan_runs');
    expect(runs.rows[0]).toEqual({ n: 0 });
    const targets = await db.client.query(`SELECT 1 FROM scan_targets WHERE competitor_id = $1`, [
      OWN_WEBSITE_ID,
    ]);
    expect(targets.rows).toEqual([]);
    const rows = await ownRows();
    expect(rows.map((r) => [r.source, r.name])).toEqual([['website', 'Casino Cashback']]);
    const refs = await db.client.query('SELECT source_ref FROM own_promotions');
    expect(refs.rows).toEqual([{ source_ref: WEBSITE_SOURCE_ID }]);
    // The row's id is the identity engine's id for the record.
    const state = await loadState(db.client, OWN_WEBSITE_ID);
    expect(rows.map((r) => r.id)).toEqual(state.promotions.map((p) => p.id));
  });

  it('own website ids stay the same over two runs', async () => {
    const s = await site([CASH, SPINS]);
    await read(s);
    const first = await db.client.query<{ id: string; updated_at: Date }>(
      'SELECT id, updated_at FROM own_promotions ORDER BY id',
    );
    await read(s, Date.UTC(2026, 11, 1, 10));
    const second = await db.client.query<{ id: string; updated_at: Date }>(
      'SELECT id, updated_at FROM own_promotions ORDER BY id',
    );
    expect(first.rows).toHaveLength(2);
    // Same ids, and an unchanged promotion is not rewritten.
    expect(second.rows).toEqual(first.rows);
  });

  it('a promotion missing from an incomplete own-website read stays', async () => {
    const s = await site([CASH, SPINS]);
    await read(s);
    const before = (await ownRows()).map((r) => r.id);
    // Friday Spins is gone from the list, and the Cashback page fails: the read is incomplete.
    s.setPromos([CASH]);
    s.failItem('cash');
    const out = await read(s);
    expect(out.complete).toBe(false);
    expect((await ownRows()).map((r) => r.id)).toEqual(before);
  });

  it('a changed own promotion keeps its id and gets the new promotion', async () => {
    const s = await site([CASH]);
    await read(s);
    const [before] = await ownRows();
    const renamed = promo('cash', 'Casino Cashback Plus', 'casino');
    s.setPromos([renamed]);
    await read(s, Date.UTC(2026, 11, 1, 10));
    expect(await ownRows()).toEqual([
      { id: before?.id, source: 'website', name: 'Casino Cashback Plus' },
    ]);
    const times = await db.client.query<{ added_at: Date; updated_at: Date }>(
      'SELECT added_at, updated_at FROM own_promotions',
    );
    // Stamped by the scan clock when stored: added in the first read, updated in the second.
    const [row] = times.rows;
    expect(row?.added_at.getTime()).toBeLessThan(Date.UTC(2026, 11, 1, 10));
    expect(row?.updated_at.getTime()).toBeGreaterThanOrEqual(Date.UTC(2026, 11, 1, 10));
  });

  it('a promotion the identity engine removes is deleted from own_promotions', async () => {
    const s = await site([CASH, SPINS]);
    await read(s);
    s.setPromos([CASH]);
    // First complete absence: pending removal, the row stays (decision 39).
    await read(s);
    expect((await ownRows()).map((r) => r.name)).toEqual(['Casino Cashback', 'Friday Spins']);
    // Second complete absence: the identity engine removes it, and so does the mirror.
    await read(s);
    expect((await ownRows()).map((r) => r.name)).toEqual(['Casino Cashback']);
  });

  it('an out-of-scope promotion is not stored', async () => {
    const s = await site([CASH, BOOST]);
    await read(s);
    expect((await ownRows()).map((r) => r.name)).toEqual(['Casino Cashback']);
    expect(s.parsed.some((u) => u.endsWith('/promo/boost'))).toBe(false);
  });

  it('a busy own-website lock refuses the read', async () => {
    const s = await site([CASH]);
    const other = await db.connect();
    try {
      await withCompetitorLock(other, OWN_WEBSITE_ID, async () => {
        await expect(read(s)).rejects.toBeInstanceOf(CompetitorBusy);
      });
    } finally {
      await other.end();
    }
    expect(await ownRows()).toEqual([]);
  });
});
