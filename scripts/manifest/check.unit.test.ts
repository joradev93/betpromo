import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sampleManifest } from '../../packages/manifest/test/sample.ts';
import { LIVE_DOMAINS, check } from './check.ts';

type Run = {
  at: string;
  complete: boolean;
  count?: number;
  items: { key: string; name?: string; page_url: string }[];
  unrendered: { key: string; reason: string }[];
};

const items = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    key: String(i),
    name: `P${i}`,
    page_url: `https://x.am/p/${i}`,
  }));
const runs = (counts: number[], over: Partial<Run> = {}): Run[] =>
  counts.map((c, i) => ({
    at: `2026-11-17T10:0${i}:00.000Z`,
    complete: true,
    count: c,
    items: items(c),
    unrendered: [],
    ...over,
  }));

function site(
  dir: string,
  domain: string,
  opts: { runs?: Run[]; human?: number; skip?: string; noOwnPage?: string[] } = {},
): void {
  const write = (kind: string, value: unknown): void => {
    if (opts.skip !== kind)
      writeFileSync(join(dir, `${domain}.${kind}.json`), JSON.stringify(value));
  };
  const m = sampleManifest({
    domain,
    no_own_page: (opts.noOwnPage ?? []).map((key) => ({ key, reason: 'no page URL' })),
  });
  write('manifest', {
    ...m,
    lists: m.lists.map((l) => ({
      ...l,
      page_url: `https://${domain}/p`,
      request: { method: 'GET', url: `https://${domain}/api` },
      item: {
        ...l.item,
        page_url: `https://${domain}/{id}`,
        fetch: { ...l.item.fetch, request: { method: 'GET', url: `https://${domain}/api/{id}` } },
      },
    })),
  });
  write('human', {
    counted_at: '2026-11-17T09:00:00.000Z',
    counted_by: 'owner',
    entries: items(opts.human ?? 20).map((i) => ({ name: i.name })),
  });
  write('replays', { runs: opts.runs ?? runs([20, 20, 20, 20, 20]) });
}

function fullDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'betpromo-recon-'));
  for (const d of LIVE_DOMAINS) site(dir, d);
  return dir;
}

describe('check (S07 acceptance over the G4 records)', () => {
  it('covers the four live sites', () => {
    expect(LIVE_DOMAINS).toEqual(['vbet.am', 'totogaming.am', 'adjarabet.am', 'daznbet.fr']);
  });

  it('passes when every site has five equal complete runs, 95% or more and full coverage', () => {
    expect(check(fullDir()).misses).toEqual([]);
  });

  it('fails when one of the five runs has a different count', () => {
    const dir = fullDir();
    site(dir, 'vbet.am', { runs: runs([20, 20, 19, 20, 20]) });
    expect(check(dir).misses).toEqual([expect.stringMatching(/^vbet\.am: .*5 runs/)]);
  });

  it('fails when a run is incomplete or there are fewer than five', () => {
    const dir = fullDir();
    site(dir, 'adjarabet.am', { runs: runs([20, 20, 20, 20]) });
    site(dir, 'daznbet.fr', {
      runs: [...runs([20, 20, 20, 20]), { at: 'x', complete: false, items: [], unrendered: [] }],
    });
    expect(check(dir).misses).toHaveLength(2);
  });

  it('fails below 95% completeness, naming the share', () => {
    const dir = fullDir();
    site(dir, 'totogaming.am', { runs: runs([47, 47, 47, 47, 47]), human: 50 });
    // 47 of 50 = 94%.
    expect(check(dir).misses).toEqual(['totogaming.am: completeness 94.00% < 95%']);
  });

  it('fails item-page coverage when a listed promotion has no item page and is not recorded as having none', () => {
    const dir = fullDir();
    const unrendered = [{ key: '99', reason: 'no page URL' }];
    site(dir, 'vbet.am', { runs: runs([20, 20, 20, 20, 20], { unrendered }) });
    expect(check(dir).misses).toEqual([expect.stringMatching(/^vbet\.am: item-page coverage/)]);
    site(dir, 'vbet.am', { runs: runs([20, 20, 20, 20, 20], { unrendered }), noOwnPage: ['99'] });
    expect(check(dir).misses).toEqual([]);
  });

  it('fails, never passes, when a file is missing', () => {
    const dir = fullDir();
    rmSync(join(dir, 'daznbet.fr.human.json'));
    expect(check(dir).misses).toEqual(['daznbet.fr: missing daznbet.fr.human.json']);
  });

  it("fails when the owner's list was not written on the day of the replays (D13 same day)", () => {
    const dir = fullDir();
    writeFileSync(
      join(dir, 'vbet.am.human.json'),
      JSON.stringify({
        counted_at: '2026-11-10T09:00:00.000Z',
        counted_by: 'owner',
        entries: items(20).map((i) => ({ name: i.name })),
      }),
    );
    expect(check(dir).misses).toEqual([expect.stringMatching(/^vbet\.am: .*same day/)]);
  });

  it('matches an unrendered entry without a key to the manifest\'s "(no key)" record', () => {
    const dir = fullDir();
    site(dir, 'vbet.am', {
      runs: runs([20, 20, 20, 20, 20], { unrendered: [{ key: '', reason: 'no page URL' }] }),
      noOwnPage: ['(no key)'],
    });
    expect(check(dir).misses).toEqual([]);
  });

  it('fails when the human list was not written by the owner', () => {
    const dir = fullDir();
    writeFileSync(
      join(dir, 'vbet.am.human.json'),
      JSON.stringify({
        counted_at: '2026-11-17T09:00:00.000Z',
        counted_by: 'agent',
        entries: [{ name: 'A' }],
      }),
    );
    expect(check(dir).misses.join('\n')).toMatch(/vbet\.am: .*human/);
  });

  it('passes on the real G4 records (recorded 2026-11-16; a missing file is still a miss, above)', () => {
    expect(check().misses).toEqual([]);
  });

  it('writes a report line per site', () => {
    const report = check(fullDir()).report;
    for (const d of LIVE_DOMAINS) expect(report).toContain(`## ${d}`);
    expect(report).toContain('100.00%');
  });
});
