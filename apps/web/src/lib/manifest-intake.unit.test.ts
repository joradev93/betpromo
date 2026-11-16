import type { SiteManifest } from '@betpromo/manifest';
import { describe, expect, it } from 'vitest';
import { sampleManifest } from '../../../../packages/manifest/test/sample.ts';
import { EXTENSION_ID } from './extension-id.ts';
import { MAX_MANIFEST_BYTES, checkRequest, intakeManifest } from './manifest-intake.ts';

function deps(): { saved: SiteManifest[]; save(m: SiteManifest): Promise<void>; now(): string } {
  const saved: SiteManifest[] = [];
  return {
    saved,
    save: (m) => {
      saved.push(m);
      return Promise.resolve();
    },
    now: () => '2026-11-16T10:05:00.000Z',
  };
}

describe('intakeManifest (POST /api/extension/manifest)', () => {
  it('stores a valid manifest and answers 201', async () => {
    const d = deps();
    expect(await intakeManifest(JSON.stringify(sampleManifest()), d)).toEqual({ status: 201 });
    expect(d.saved).toEqual([sampleManifest()]);
  });

  it('answers 400 to a body that is not JSON', async () => {
    const d = deps();
    expect((await intakeManifest('{', d)).status).toBe(400);
    expect(d.saved).toEqual([]);
  });

  it('answers 400 naming the path of an invalid field', async () => {
    const d = deps();
    const bad = sampleManifest();
    const body = JSON.stringify({ ...bad, lists: [{ ...bad.lists[0], tier: 'x' }] });
    const result = await intakeManifest(body, d);
    expect(result.status).toBe(400);
    expect(result.error).toMatch(/lists\.0\.tier/);
    expect(d.saved).toEqual([]);
  });

  it('answers 413 to a body over 1 MB and stores nothing', async () => {
    const d = deps();
    expect(MAX_MANIFEST_BYTES).toBe(1_000_000);
    const result = await intakeManifest('x'.repeat(MAX_MANIFEST_BYTES + 1), d);
    expect(result.status).toBe(413);
    expect(d.saved).toEqual([]);
  });

  it('counts bytes, not characters (Armenian text is two bytes a letter)', async () => {
    const d = deps();
    const result = await intakeManifest('Ա'.repeat(MAX_MANIFEST_BYTES / 2 + 1), d);
    expect(result.status).toBe(413);
  });

  it('refuses a list page on another site (Review Focus 5)', async () => {
    const d = deps();
    const m = sampleManifest();
    const body = JSON.stringify({
      ...m,
      lists: [{ ...m.lists[0], page_url: 'https://evil.example/promotions' }],
    });
    expect(await intakeManifest(body, d)).toEqual({
      status: 400,
      error: 'url outside domain: https://evil.example/promotions',
    });
    expect(d.saved).toEqual([]);
  });

  it('refuses a list request or an item template on another site', async () => {
    const d = deps();
    const m = sampleManifest();
    const list = m.lists[0];
    if (list === undefined) throw new Error('sample has a list');
    const request = JSON.stringify({
      ...m,
      lists: [{ ...list, request: { method: 'GET', url: 'https://evil.example/api' } }],
    });
    expect((await intakeManifest(request, d)).status).toBe(400);
    const item = JSON.stringify({
      ...m,
      lists: [{ ...list, item: { ...list.item, page_url: 'https://evil.example/{id}' } }],
    });
    expect((await intakeManifest(item, d)).status).toBe(400);
    expect(d.saved).toEqual([]);
  });

  it('accepts subdomains of the domain (go-cms.vbet.am, www.vbet.am)', async () => {
    const d = deps();
    expect((await intakeManifest(JSON.stringify(sampleManifest()), d)).status).toBe(201);
  });
});

describe('review I6: only the extension can post, as JSON, within the size limit', () => {
  const ok = {
    contentType: 'application/json',
    origin: `chrome-extension://${EXTENSION_ID}`,
    contentLength: '1200',
  };

  it('accepts the extension posting JSON', () => {
    expect(checkRequest(ok)).toBeUndefined();
    expect(checkRequest({ ...ok, contentType: 'application/json; charset=utf-8' })).toBeUndefined();
  });

  it('refuses another origin, a missing origin and a text/plain body (cross-site simple request)', () => {
    expect(checkRequest({ ...ok, origin: 'https://evil.example' })).toEqual({
      status: 403,
      error: 'not from the BetPromoAI extension',
    });
    expect(checkRequest({ ...ok, origin: undefined })?.status).toBe(403);
    expect(checkRequest({ ...ok, contentType: 'text/plain' })).toEqual({
      status: 415,
      error: 'send application/json',
    });
  });

  it('refuses a declared length over 1 MB before reading the body', () => {
    expect(checkRequest({ ...ok, contentLength: String(MAX_MANIFEST_BYTES + 1) })?.status).toBe(
      413,
    );
  });
});

describe('review I7: a manifest may not point the server at a private address', () => {
  it('refuses an IP-literal or loopback domain unless local sites are allowed (e2e only)', async () => {
    for (const domain of ['169.254.169.254', '10.0.0.5', '127.0.0.1', 'localhost']) {
      const d = deps();
      const m = sampleManifest({ domain });
      const body = JSON.stringify({
        ...m,
        lists: m.lists.map((l) => ({
          ...l,
          page_url: `http://${domain}/p`,
          request: { method: 'GET', url: `http://${domain}/api` },
          item: {
            ...l.item,
            page_url: `http://${domain}/{id}`,
            fetch: { ...l.item.fetch, request: { method: 'GET', url: `http://${domain}/{id}` } },
          },
        })),
      });
      expect((await intakeManifest(body, d)).status).toBe(400);
      expect((await intakeManifest(body, { ...d, allowLocal: true })).status).toBe(201);
    }
  });
});

describe('D15: a new reconnaissance never narrows the stored scope', () => {
  it('answers 409 naming the verticals the new manifest would drop, and stores nothing', async () => {
    const d = deps();
    const stored = sampleManifest({ scope: ['casino', 'sports', 'multi'] });
    const narrower = sampleManifest({ scope: ['casino', 'multi'] });
    const result = await intakeManifest(JSON.stringify(narrower), {
      ...d,
      load: () => Promise.resolve(stored),
    });
    expect(result).toEqual({
      status: 409,
      error: 'learn this site with sports too: the stored manifest covers it',
    });
    expect(d.saved).toEqual([]);
  });

  it('stores a manifest with the same or a wider scope', async () => {
    const d = deps();
    const stored = sampleManifest({ scope: ['casino', 'multi'] });
    const wider = sampleManifest({ scope: ['casino', 'sports', 'multi'] });
    expect(
      (await intakeManifest(JSON.stringify(wider), { ...d, load: () => Promise.resolve(stored) }))
        .status,
    ).toBe(201);
  });
});

describe('D15: a stored manifest in an older format is replaced, not a server error', () => {
  it('stores the new manifest when the stored one cannot be read', async () => {
    const d = deps();
    const result = await intakeManifest(JSON.stringify(sampleManifest()), {
      ...d,
      load: () => Promise.reject(new Error('invalid site manifest — scope: required')),
    });
    expect(result.status).toBe(201);
    expect(d.saved).toHaveLength(1);
  });
});
