/**
 * The group of links that are the promotion cards (D4): the largest set of same-site links that
 * share their place in the page. Navigation, language switches and links back to the list itself
 * are never cards.
 */
import { bareHost, canonicalUrl, inDomain } from '@betpromo/manifest';
import { parse } from 'node-html-parser';
import { inFurniture } from './dom.ts';
import type { DomLink, Observation } from './observation.ts';

export { inFurniture };

export interface LinkGroup {
  readonly key: string;
  readonly links: readonly DomLink[];
}

/** How many ancestor tokens decide that two links sit in the same place. */
const GROUP_DEPTH = 4;
const LANGUAGE = /^\/[a-z]{2}(?=\/|$)/;

const pathWithoutLanguage = (url: string): string => {
  const p = new URL(url).pathname.replace(/\/+$/, '').replace(LANGUAGE, '');
  return p === '' ? '/' : p;
};

/** A link to the list itself, a language version of it, or one of its parent paths. */
function isListLink(href: string, listUrl: string): boolean {
  const link = pathWithoutLanguage(href);
  const list = pathWithoutLanguage(listUrl);
  return link === '/' || link === list || list.startsWith(`${link}/`);
}

export function itemLinkGroup(obs: Observation): LinkGroup | undefined {
  const domain = bareHost(new URL(obs.start_url).hostname);
  const groups = new Map<string, Map<string, DomLink>>();
  for (const link of obs.dom_links) {
    let canonical: string;
    try {
      canonical = canonicalUrl(link.href, obs.final_url);
    } catch {
      continue;
    }
    if (
      !inDomain(canonical, domain) ||
      isListLink(canonical, obs.final_url) ||
      inFurniture(link.chain)
    )
      continue;
    const key = link.chain.slice(0, GROUP_DEPTH).join(' < ');
    const group = groups.get(key) ?? new Map<string, DomLink>();
    if (!group.has(canonical)) group.set(canonical, link);
    groups.set(key, group);
  }
  let best: LinkGroup | undefined;
  for (const [key, links] of groups) {
    if (links.size >= 2 && (best === undefined || links.size > best.links.length)) {
      best = { key, links: [...links.values()] };
    }
  }
  return best;
}

/** Class names a plain CSS selector can hold without escaping (Tailwind's `lg:mb-4` cannot). */
const PLAIN_CLASS = /^-?[A-Za-z_][A-Za-z0-9_-]*$/;

const classSelector = (token: string): string | undefined => {
  const classes = token
    .split('.')
    .slice(1)
    .filter((c) => PLAIN_CLASS.test(c));
  return classes.length === 0 ? undefined : `.${classes.join('.')}`;
};

/**
 * A CSS selector that picks exactly the group's links in `html` (the raw, no-cookie page), or
 * undefined when the raw page does not hold them (a client-rendered list).
 */
export function deriveSelector(group: LinkGroup, html: string, base: string): string | undefined {
  const want = new Set(group.links.map((l) => canonicalUrl(l.href, base)));
  const root = parse(html);
  const picks = (selector: string): boolean => {
    const got = new Set<string>();
    let picked: ReturnType<typeof root.querySelectorAll>;
    try {
      picked = root.querySelectorAll(selector);
    } catch {
      return false;
    }
    for (const a of picked) {
      try {
        const href =
          a.getAttribute('href') ?? a.getAttribute('data-href') ?? a.getAttribute('data-url');
        got.add(canonicalUrl(href ?? '', base));
      } catch {
        return false;
      }
    }
    return got.size === want.size && [...want].every((u) => got.has(u));
  };
  const first = group.links[0];
  const target = first === undefined || first.attr === 'href' ? 'a[href]' : `[${first.attr}]`;
  const parts = (first?.chain ?? []).map(classSelector).filter((s): s is string => s !== undefined);
  for (const part of parts) {
    const selector = `${part} ${target}`;
    if (picks(selector)) return selector;
  }
  for (const [i, inner] of parts.entries()) {
    for (const outer of parts.slice(i + 1)) {
      const selector = `${outer} ${inner} ${target}`;
      if (picks(selector)) return selector;
    }
  }
  return undefined;
}
