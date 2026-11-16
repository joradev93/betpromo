/**
 * Intake of a manifest posted by the extension (owner decision D8). Validates the format and that
 * every literal URL stays on the competitor's own domain or its subdomains, then stores it.
 * Known limit: no authentication until S10d adds sessions; local use only.
 */
import type { SiteManifest } from '@betpromo/manifest';
import { inDomain, parseManifest, widensScope } from '@betpromo/manifest';
import { EXTENSION_ID } from './extension-id.ts';

export const MAX_MANIFEST_BYTES = 1_000_000;

export interface IntakeDeps {
  save(m: SiteManifest): Promise<void>;
  now(): string;
  /** Lets a loopback or IP-address domain through: the local e2e site only (review I7). */
  allowLocal?: boolean;
  /** The stored manifest of a domain, to keep its scope (D15). */
  load?(domain: string): Promise<SiteManifest | undefined>;
}

export interface IntakeResult {
  readonly status: 201 | 400 | 403 | 409 | 413 | 415;
  readonly error?: string;
}

export interface RequestFacts {
  readonly contentType: string | undefined;
  readonly origin: string | undefined;
  readonly contentLength: string | undefined;
}

/**
 * Checks made before the body is read (review I6): only the BetPromoAI extension may post, only
 * JSON (a text/plain post from any web page would need no CORS preflight), and the declared size
 * must fit.
 */
export function checkRequest(r: RequestFacts): IntakeResult | undefined {
  if (r.origin !== `chrome-extension://${EXTENSION_ID}`) {
    return { status: 403, error: 'not from the BetPromoAI extension' };
  }
  if (r.contentType?.split(';')[0]?.trim().toLowerCase() !== 'application/json') {
    return { status: 415, error: 'send application/json' };
  }
  if (r.contentLength !== undefined && Number(r.contentLength) > MAX_MANIFEST_BYTES) {
    return { status: 413, error: `manifest over ${MAX_MANIFEST_BYTES} bytes` };
  }
  return undefined;
}

/** A domain that is an IP address or loopback: replaying it would reach a private network. */
const LOCAL_DOMAIN = /^(localhost|\d{1,3}(\.\d{1,3}){3}|\[.*\])$/;

/** The URL of a template whose scheme and host are literal; undefined when the host is a placeholder. */
function literalOrigin(template: string): string | undefined {
  const m = /^https?:\/\/[^/{}?#]+(?=[/?#]|$)/.exec(template);
  return m?.[0];
}

function urlsOutside(m: SiteManifest): string[] {
  const out: string[] = [];
  for (const list of m.lists) {
    for (const url of [list.page_url, list.request.url])
      if (!inDomain(url, m.domain)) out.push(url);
    for (const t of [list.item.page_url, list.item.fetch.request.url]) {
      const origin = literalOrigin(t);
      if (origin !== undefined && !inDomain(origin, m.domain)) out.push(t);
    }
  }
  return out;
}

export async function intakeManifest(body: string, deps: IntakeDeps): Promise<IntakeResult> {
  if (new TextEncoder().encode(body).length > MAX_MANIFEST_BYTES) {
    return { status: 413, error: `manifest over ${MAX_MANIFEST_BYTES} bytes` };
  }
  let manifest: SiteManifest;
  try {
    manifest = parseManifest(JSON.parse(body));
  } catch (e) {
    return { status: 400, error: e instanceof Error ? e.message : 'invalid manifest' };
  }
  if (LOCAL_DOMAIN.test(manifest.domain) && deps.allowLocal !== true) {
    return { status: 400, error: 'domain must be a public site name, not an address' };
  }
  const outside = urlsOutside(manifest);
  if (outside.length > 0)
    return { status: 400, error: `url outside domain: ${outside.join(', ')}` };
  // D15: a reconnaissance for one operator never takes away verticals learned for another.
  // A stored row that no longer fits the format has no scope to keep: the new manifest replaces it.
  const stored = await deps.load?.(manifest.domain).catch(() => undefined);
  const dropped = widensScope(stored, manifest);
  if (dropped.length > 0) {
    return {
      status: 409,
      error: `learn this site with ${dropped.join(', ')} too: the stored manifest covers it`,
    };
  }
  await deps.save(manifest);
  return { status: 201 };
}
