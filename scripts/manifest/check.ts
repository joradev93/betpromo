/**
 * S07 acceptance over the G4 records (gate G7, ratified 2026-11-16): on each live site, five
 * complete replays with the same count, completeness ≥ 95% against the owner's list, and every
 * listed promotion reaching its own page unless the manifest records it has none. A missing file
 * is a miss: before the owner runs G4, S07 cannot pass.
 */
import type { SiteManifest } from '@betpromo/manifest';
import { parseManifest } from '@betpromo/manifest';
import { completeness } from './completeness.ts';
import type { HumanList, Run } from './records.ts';
import {
  LIVE_DOMAINS,
  RECON_DIR,
  humanListSchema,
  readJson,
  recordPath,
  replaysSchema,
} from './records.ts';

export { LIVE_DOMAINS };

export const COMPLETENESS_MIN = 0.95;
export const REPLAYS = 5;

const pct = (x: number): string => `${(100 * x).toFixed(2)}%`;

interface SiteResult {
  readonly domain: string;
  readonly misses: string[];
  readonly lines: string[];
}

function checkSite(dir: string, domain: string): SiteResult {
  const misses: string[] = [];
  const lines: string[] = [];
  const read = <T>(
    kind: 'manifest' | 'human' | 'replays',
    parse: (x: unknown) => T,
  ): T | undefined => {
    const raw = readJson(recordPath(dir, domain, kind));
    if (raw === undefined) {
      misses.push(`${domain}: missing ${domain}.${kind}.json`);
      return undefined;
    }
    try {
      return parse(raw);
    } catch (e) {
      misses.push(
        `${domain}: invalid ${kind} record — ${e instanceof Error ? e.message.split('\n')[0] : 'unreadable'}`,
      );
      return undefined;
    }
  };
  const manifest = read<SiteManifest>('manifest', parseManifest);
  const human = read<HumanList>('human', (x) => humanListSchema.parse(x));
  const replays = read<{ runs: Run[] }>('replays', (x) => replaysSchema.parse(x));
  if (manifest === undefined || human === undefined || replays === undefined)
    return { domain, misses, lines: ['Not run yet.'] };

  const last = replays.runs.slice(-REPLAYS);
  const counts = last.map((r) =>
    r.complete && r.count !== undefined ? String(r.count) : 'incomplete',
  );
  lines.push(`Replays: ${counts.join(', ') || 'none'}`);
  const stable =
    last.length === REPLAYS &&
    last.every((r) => r.complete && r.count !== undefined && r.count === last[0]?.count);
  if (!stable)
    misses.push(
      `${domain}: ${REPLAYS} runs must be complete with the same count (got ${counts.join(', ') || 'none'})`,
    );

  // Completeness and coverage are read from the last complete run; an incomplete run has no
  // count to compare (stability above already fails it).
  const final = [...last].reverse().find((r) => r.complete);
  if (final !== undefined) {
    // D13: the owner's list is written on the day the replays run.
    if (human.counted_at.slice(0, 10) !== final.at.slice(0, 10)) {
      misses.push(
        `${domain}: the owner's list (${human.counted_at.slice(0, 10)}) and the replays (${final.at.slice(0, 10)}) are not from the same day`,
      );
    }
    const base = manifest.lists[0]?.page_url ?? `https://${domain}/`;
    const c = completeness(human.entries, final.items, base);
    lines.push(`Completeness: ${c.matched} of ${c.total} = ${pct(c.ratio)}`);
    if (c.missing.length > 0)
      lines.push(`Missing: ${c.missing.map((m) => m.name ?? m.url).join('; ')}`);
    if (c.extras.length > 0)
      lines.push(
        `Extras (not on the owner's list): ${c.extras.map((e) => e.name ?? e.page_url).join('; ')}`,
      );
    if (c.ratio < COMPLETENESS_MIN)
      misses.push(
        `${domain}: completeness ${pct(c.ratio)} < ${Math.round(COMPLETENESS_MIN * 100)}%`,
      );

    const recorded = new Set(manifest.no_own_page.map((n) => n.key));
    const unexplained = final.unrendered.filter(
      (u) => !recorded.has(u.key === '' ? '(no key)' : u.key),
    );
    lines.push(
      `Item pages: ${final.items.length} reached; ${final.unrendered.length - unexplained.length} recorded as having none; ${unexplained.length} unexplained`,
    );
    if (unexplained.length > 0) {
      misses.push(
        `${domain}: item-page coverage — ${unexplained.length} listed promotion(s) have no item page and are not recorded as having none`,
      );
    }
  }
  return { domain, misses, lines };
}

export function check(dir: string = RECON_DIR): { misses: string[]; report: string } {
  const sites = LIVE_DOMAINS.map((d) => checkSite(dir, d));
  const report = [
    '# S07 acquisition (gate G4 records)',
    '',
    'Information only. Written by `pnpm manifest check` from `fixtures/recon/`. Thresholds: gate G7, ratified 2026-11-16.',
    '',
    ...sites.flatMap((s) => [
      `## ${s.domain}`,
      '',
      ...s.lines.map((l) => `- ${l}`),
      ...s.misses.map((m) => `- MISS: ${m}`),
      '',
    ]),
  ].join('\n');
  return { misses: sites.flatMap((s) => s.misses), report };
}
