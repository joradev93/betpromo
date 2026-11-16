/**
 * Builds reconnaissance observations from corpus files, the way the content script builds them
 * from the live DOM. Test support only.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { HTMLElement } from 'node-html-parser';
import { parse } from 'node-html-parser';
import type { ElementLike } from './dom.ts';
import { chainOf } from './dom.ts';
import type { DomLink, LinkAttribute, NetworkEntry, Observation } from './observation.ts';

export const fixture = (rel: string): string =>
  readFileSync(fileURLToPath(new URL(`../../../../fixtures/${rel}`, import.meta.url)), 'utf8');

function adapt(el: HTMLElement | null): ElementLike | undefined {
  if (el === null || el.tagName === undefined || el.tagName === null) return undefined;
  const tag = el.tagName.toLowerCase();
  if (tag === 'html') return undefined;
  return {
    tag,
    classes: (el.getAttribute('class') ?? '').split(/\s+/).filter((c) => c !== ''),
    parent: adapt(el.parentNode),
  };
}

/** Every link-like element of a page (`a[href]`, `[data-href]`, `[data-url]`), with its ancestor chain. */
export function domLinks(html: string, base: string): DomLink[] {
  return parse(html)
    .querySelectorAll('a[href], [data-href], [data-url]')
    .map((a) => {
      const self = adapt(a);
      const attr: LinkAttribute = a.hasAttribute('href')
        ? 'href'
        : a.hasAttribute('data-href')
          ? 'data-href'
          : 'data-url';
      return {
        href: new URL(a.getAttribute(attr) ?? '', base).href,
        attr,
        text: a.textContent.replace(/\s+/g, ' ').trim(),
        chain: self === undefined ? [] : chainOf(self),
      };
    });
}

export function observation(
  over: Partial<Observation> & Pick<Observation, 'start_url'>,
): Observation {
  return {
    final_url: over.start_url,
    raw: { status: 200, body: '' },
    dom_links: [],
    tabs: [],
    network: [],
    opened: [],
    item_visits: [],
    signals: { login_form: false, load_more: false, modal: false, drawer: false },
    ...over,
  };
}

export function jsonEntry(
  url: string,
  body: string,
  opts: Partial<NetworkEntry> = {},
): NetworkEntry {
  return {
    request: { method: 'GET', url },
    status: 200,
    mime: 'application/json',
    body,
    replay: { status: 200, body },
    ...opts,
  };
}

export const SPA_SHELL =
  '<!doctype html><html><head><title>VBET</title></head><body><noscript>You need to enable JavaScript to run this app.</noscript><div id="root"></div></body></html>';
