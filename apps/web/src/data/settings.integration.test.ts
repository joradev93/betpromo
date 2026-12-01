import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { freshDatabase } from '../../../worker/src/test/db.ts';
import { saveTarget } from '../../../worker/src/targets.ts';
import { countUnlearnedCompetitors, loadCapture } from './capture.ts';
import { addCompetitor, loadRescanNotice, saveProducts } from './settings.ts';

let client: pg.Client;
let drop: () => Promise<void>;
const now = new Date('2026-12-01T10:00:00Z');
const later = new Date('2026-12-01T11:00:00Z');

beforeAll(async () => {
  ({ client, drop } = await freshDatabase('betpromo_s10c_settings'));
});
afterAll(async () => {
  await drop();
});
beforeEach(async () => {
  await client.query(
    'TRUNCATE workspace, competitor_learning, scan_targets, site_manifests, manual_scans CASCADE',
  );
});

async function workspace(products: string[] = ['casino'], limit = 3): Promise<void> {
  await client.query(
    `INSERT INTO workspace (id, name, region, website, products, jurisdictions, competitor_limit, created_at)
     VALUES ('default', 'Acme Casino', 'United Kingdom', 'https://www.acme.example/promotions', $1,
             '["UKGC"]', $2, $3)`,
    [JSON.stringify(products), limit, now],
  );
}

let ids = 0;
const deps = {
  saveTarget,
  newId: () => {
    ids += 1;
    return `id-${String(ids)}`;
  },
};

async function targets(): Promise<{ domain: string; active_verticals: string[]; url: string }[]> {
  const { rows } = await client.query<{ domain: string; active_verticals: string[]; url: string }>(
    `SELECT t.domain, t.active_verticals, l.url FROM scan_targets t
       JOIN competitor_learning l USING (competitor_id) ORDER BY t.domain`,
  );
  return rows;
}

async function manualScan(status: string, createdAt: Date): Promise<void> {
  await client.query(
    `INSERT INTO manual_scans (status, created_at, limits) VALUES ($1, $2, '{}')`,
    [status, createdAt],
  );
}

describe('addCompetitor', () => {
  it('adds a scan target with the workspace verticals and a learning row', async () => {
    await workspace(['casino', 'live_casino']);
    expect(await addCompetitor(client, 'https://www.rival.com/promotions', deps)).toEqual({
      ok: true,
      domain: 'rival.com',
    });
    expect(await targets()).toEqual([
      {
        domain: 'rival.com',
        active_verticals: ['casino', 'live_casino', 'multi'],
        url: 'https://www.rival.com/promotions',
      },
    ]);
  });

  it('refuses a duplicate domain, the own website, an invalid address and a full list', async () => {
    await workspace(['casino'], 2);
    await addCompetitor(client, 'https://rival.com/p', deps);
    expect(await addCompetitor(client, 'https://www.rival.com/other', deps)).toEqual({
      ok: false,
      reason: 'duplicate',
    });
    expect(await addCompetitor(client, 'https://acme.example/', deps)).toEqual({
      ok: false,
      reason: 'own_website',
    });
    expect(await addCompetitor(client, 'not a url', deps)).toMatchObject({
      ok: false,
      reason: 'invalid',
    });
    await addCompetitor(client, 'https://second.com/p', deps);
    expect(await addCompetitor(client, 'https://third.com/p', deps)).toEqual({
      ok: false,
      reason: 'limit',
    });
    expect((await targets()).map((t) => t.domain)).toEqual(['rival.com', 'second.com']);
  });

  it('needs a workspace', async () => {
    expect(await addCompetitor(client, 'https://rival.com/p', deps)).toEqual({
      ok: false,
      reason: 'no_workspace',
    });
  });

  it('lists the new competitor as not learned on the scan screen', async () => {
    await workspace();
    await addCompetitor(client, 'https://rival.com/p', deps);
    const capture = await loadCapture(client);
    expect(capture.competitors).toMatchObject([
      { domain: 'rival.com', url: 'https://rival.com/p', learned: false },
    ]);
  });
});

describe('saveProducts', () => {
  it('updates the workspace and every scan target, in catalogue order', async () => {
    await workspace(['casino']);
    await addCompetitor(client, 'https://rival.com/p', deps);
    expect(await saveProducts(client, ['live_casino', 'casino'], now)).toEqual({ ok: true });
    const { rows } = await client.query<{ products: string[] }>(
      `SELECT products FROM workspace WHERE id = 'default'`,
    );
    expect(rows[0]?.products).toEqual(['casino', 'live_casino']);
    expect((await targets())[0]?.active_verticals).toEqual(['casino', 'live_casino', 'multi']);
  });

  it('refuses no product, a product outside the MVP, a duplicate and a missing workspace', async () => {
    expect(await saveProducts(client, ['casino'], now)).toEqual({
      ok: false,
      reason: 'no_workspace',
    });
    await workspace();
    for (const bad of [[], ['poker'], ['casino', 'casino'], [42]]) {
      expect(await saveProducts(client, bad, now)).toEqual({ ok: false, reason: 'invalid' });
    }
  });
});

describe('the re-scan notice', () => {
  it('names an added product until a manual scan created after the change is done', async () => {
    await workspace(['casino']);
    expect(await loadRescanNotice(client)).toBeUndefined();
    await saveProducts(client, ['casino', 'live_casino'], now);
    expect(await loadRescanNotice(client)).toEqual({
      id: `rescan-${String(now.getTime())}`,
      products: ['live_casino'],
    });
    // A scan from before the change, and one that did not finish, change nothing.
    await manualScan('done', new Date('2026-12-01T09:00:00Z'));
    await manualScan('stopped', later);
    expect(await loadRescanNotice(client)).toBeDefined();
    await manualScan('done', later);
    expect(await loadRescanNotice(client)).toBeUndefined();
  });

  it('shows nothing for a removed product', async () => {
    await workspace(['casino', 'live_casino']);
    await saveProducts(client, ['casino'], now);
    expect(await loadRescanNotice(client)).toBeUndefined();
  });

  it('drops a product removed again, and keeps a waiting one when another is added', async () => {
    await workspace(['live_casino']);
    await saveProducts(client, ['casino', 'live_casino'], now);
    await saveProducts(client, ['live_casino'], later);
    expect(await loadRescanNotice(client)).toBeUndefined();

    await saveProducts(client, ['casino', 'live_casino'], now);
    // Removing the other product keeps casino waiting, with the clock of its own change.
    await saveProducts(client, ['casino'], later);
    expect(await loadRescanNotice(client)).toEqual({
      id: `rescan-${String(now.getTime())}`,
      products: ['casino'],
    });
  });

  it('restarts with a new id when a product is added after a re-scan', async () => {
    await workspace(['casino']);
    await saveProducts(client, ['casino', 'live_casino'], now);
    await manualScan('done', now);
    await saveProducts(client, ['live_casino'], later);
    await saveProducts(client, ['casino', 'live_casino'], later);
    expect(await loadRescanNotice(client)).toEqual({
      id: `rescan-${String(later.getTime())}`,
      products: ['casino'],
    });
  });
});

describe('learning after a product change', () => {
  it('learns a site again when its manifest skipped a newly active vertical', async () => {
    await workspace(['casino']);
    await addCompetitor(client, 'https://rival.com/p', deps);
    await client.query(
      `INSERT INTO site_manifests (domain, version, manifest, learned_at, updated_at)
       VALUES ('rival.com', 1, $1, $2, $2)`,
      [
        JSON.stringify({
          skipped: [{ label: 'Live Casino', vertical: 'live_casino', reason: 'inactive_vertical' }],
        }),
        now,
      ],
    );
    expect((await loadCapture(client)).competitors[0]?.learned).toBe(true);
    expect(await countUnlearnedCompetitors(client, 3, ['casino'])).toBe(0);

    await saveProducts(client, ['casino', 'live_casino'], now);
    expect((await loadCapture(client)).competitors[0]?.learned).toBe(false);
    expect(await countUnlearnedCompetitors(client, 3, ['casino', 'live_casino'])).toBe(1);
  });
});
