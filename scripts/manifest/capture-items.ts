/**
 * Item pages reached at G4 → corpus candidates (owner decision D14). An item read from a JSON
 * endpoint is saved as an endpoint fixture (response.json + meta.json), the way S02/S03 endpoint
 * fixtures are. An HTML item page is listed for capture in the owner's Chrome with the S01 capture
 * tool, which records what a person sees. Nothing here writes ground truth, and nothing lands in
 * the corpus itself: candidates go to fixtures/recon/captured/ until their ground truth is drafted
 * and approved (D8).
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ItemFetch } from '@betpromo/manifest';
import { canonicalUrl } from '@betpromo/manifest';

const FIXTURES = fileURLToPath(new URL('../../fixtures/', import.meta.url));

/** Canonical URLs of every corpus fixture (page URL or endpoint request URL). */
export function corpusUrls(root: string = FIXTURES): Set<string> {
  const out = new Set<string>();
  for (const d of readdirSync(root, { withFileTypes: true })) {
    const meta = join(root, d.name, 'meta.json');
    if (!d.isDirectory() || !existsSync(meta)) continue;
    const url = (JSON.parse(readFileSync(meta, 'utf8')) as { url?: unknown }).url;
    if (typeof url === 'string') out.add(canonicalUrl(url, url));
  }
  return out;
}

export function planCapture(
  items: readonly ItemFetch[],
  inCorpus: ReadonlySet<string>,
): { endpoint: ItemFetch[]; chrome: ItemFetch[] } {
  const known = (u: string): boolean => inCorpus.has(canonicalUrl(u, u));
  const fresh = items.filter((i) => !known(i.page_url) && !known(i.request.url));
  return {
    endpoint: fresh.filter((i) => i.content.kind === 'json'),
    chrome: fresh.filter((i) => i.content.kind === 'html'),
  };
}

/** <domain>-<YYYY-MM-DD>, then -2, -3 … when taken (the corpus naming, tools/capture D4). */
function fixtureId(domain: string, at: string, taken: ReadonlySet<string>): string {
  const base = `${domain}-${at.slice(0, 10)}`;
  if (!taken.has(base)) return base;
  for (let n = 2; ; n += 1) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

export function writeEndpointItem(
  dir: string,
  domain: string,
  item: ItemFetch,
  body: string,
  capturedAt: string,
  taken: ReadonlySet<string>,
): string {
  const existing = existsSync(dir) ? readdirSync(dir) : [];
  const id = fixtureId(domain, capturedAt, new Set([...taken, ...existing]));
  mkdirSync(join(dir, id), { recursive: true });
  writeFileSync(join(dir, id, 'response.json'), body);
  const meta = {
    source: 'endpoint',
    url: item.request.url,
    method: item.request.method,
    ...(item.request.body === undefined ? {} : { body: item.request.body }),
    captured_at: capturedAt,
  };
  writeFileSync(join(dir, id, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`);
  return id;
}

/** Fixture ids already used in the corpus. */
export function corpusIds(root: string = FIXTURES): Set<string> {
  return new Set(
    readdirSync(root, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name),
  );
}
