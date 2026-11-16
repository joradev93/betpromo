/** URL helpers for item pages: absolute resolution, a canonical form for counting, the domain check. */

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);

/** Language path prefixes seen on betting sites; one page in several languages is one page. */
const LANGUAGE_PREFIX =
  /^\/(en|hy|ru|fr|de|es|it|pt|tr|ka|uk|pl|nl|ro|el|sv|fi|da|no|cs|hu|az|kk|uz)(?=\/|$)/i;

/** The absolute http(s) URL of `href` against `base`, without a fragment; undefined if not one. */
export function absoluteUrl(href: string, base: string): string | undefined {
  try {
    const url = new URL(href.trim(), base);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return undefined;
    url.hash = '';
    return url.href;
  } catch {
    return undefined;
  }
}

/** A host without a leading "www.", lowercased. */
export function bareHost(host: string): string {
  return host.toLowerCase().replace(/^www\./, '');
}

/**
 * One spelling per page, for counting and comparing (never for fetching): https (loopback hosts
 * keep their scheme), host lowercased without "www.", no fragment, no trailing slash except the
 * root, no leading language segment (`/hy/`). The query is kept: it can tell two promotions
 * apart (S04 D3).
 */
export function canonicalUrl(href: string, base: string): string {
  const abs = absoluteUrl(href, base);
  if (abs === undefined) throw new Error(`not an http(s) URL: ${href}`);
  const url = new URL(abs);
  if (!LOOPBACK.has(url.hostname)) url.protocol = 'https:';
  url.hostname = bareHost(url.hostname);
  url.pathname = url.pathname.replace(LANGUAGE_PREFIX, '') || '/';
  if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, '');
  return url.href;
}

/** True when `url`'s host is `domain` or one of its subdomains ("www." ignored). */
export function inDomain(url: string, domain: string): boolean {
  const host = bareHost(new URL(url).hostname);
  const d = bareHost(domain);
  return host === d || host.endsWith(`.${d}`);
}
