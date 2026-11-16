/**
 * Content script: reads the live page for the service worker (links, tabs, cards without links,
 * text lines, signals) and clicks what it is told to click. It never fills a form, never signs
 * in, never accepts anything. Analysis happens in recon/, not here.
 */
import { inDomain, labelText } from '@betpromo/manifest';
import PROMOTION_WORDS from './recon/promotion-words.json' with { type: 'json' };
import type { ElementLike } from './recon/dom.ts';
import { chainOf, inFurniture, pickScope, tokenOf } from './recon/dom.ts';
import { isRiskyAction } from './recon/safety.ts';
import { tabCandidates } from './recon/scope.ts';
import type { DomLink, LinkAttribute } from './recon/observation.ts';
import { LINK_ATTRIBUTES } from './recon/observation.ts';

export type ContentCommand =
  | { readonly cmd: 'collect' }
  | { readonly cmd: 'text_lines' }
  | { readonly cmd: 'click_card'; readonly n: number }
  | { readonly cmd: 'click_tab'; readonly label: string }
  | { readonly cmd: 'scroll' }
  | { readonly cmd: 'iframes' }
  | { readonly cmd: 'main_frame'; readonly domain: string };

export interface Collected {
  readonly dom_links: DomLink[];
  readonly tabs: { label: string; href?: string }[];
  readonly cards: number;
  readonly promo_link?: string;
  /** The page as built, capped: the rule of a browser-tier list runs on it. */
  readonly rendered: string;
  readonly signals: { login_form: boolean; load_more: boolean; modal: boolean; drawer: boolean };
}

declare global {
  interface Window {
    __betpromoContent?: true;
  }
}

function adapt(el: Element | null): ElementLike | undefined {
  if (el === null) return undefined;
  const tag = el.tagName.toLowerCase();
  if (tag === 'html') return undefined;
  return {
    tag,
    classes: [...el.classList],
    get parent() {
      return adapt(el.parentElement);
    },
  };
}

const visible = (el: Element): boolean => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};

// Icon-font glyphs and entities are not part of a label (G4: totogaming tab labels).
const text = (el: Element): string => labelText(el.textContent ?? '');

/**
 * A link the user can reach: shown itself, or inside a shown card (G4: totogaming's card links
 * are "See more" buttons in a hover layer with display none). Hidden menus are still dropped by
 * the furniture rule, and clicked cards take priority over link groups.
 */
function reachable(el: Element): boolean {
  let node: Element | null = el;
  for (let level = 0; node !== null && level <= 4; level += 1, node = node.parentElement) {
    if (visible(node)) return true;
  }
  return false;
}

function links(): DomLink[] {
  const selector = LINK_ATTRIBUTES.map((a) => (a === 'href' ? 'a[href]' : `[${a}]`)).join(', ');
  // Hidden menus and closed panels are not what the user sees (review C2).
  return [...scope().querySelectorAll(selector)].filter(reachable).flatMap((el) => {
    const attr: LinkAttribute = el.hasAttribute('href')
      ? 'href'
      : el.hasAttribute('data-href')
        ? 'data-href'
        : 'data-url';
    const value = el.getAttribute(attr) ?? '';
    try {
      const self = adapt(el);
      return [
        {
          href: new URL(value, location.href).href,
          attr,
          text: text(el).slice(0, 200),
          chain: self === undefined ? [] : chainOf(self),
        },
      ];
    } catch {
      return [];
    }
  });
}

/** Where the list is read: an open promotions dialog, else the whole page (G4: adjarabet). */
function scope(): Element {
  const dialogs = [
    ...document.querySelectorAll('[role="dialog"], [aria-modal="true"], dialog[open]'),
  ];
  const at = pickScope(
    dialogs.map((d) => ({
      visible: visible(d),
      images: [...d.querySelectorAll('img')].filter(visible).length,
    })),
  );
  return dialogs[at] ?? document.body;
}

let cardElements: Element[] = [];

/** Pages larger than this are not kept as the built page (a browser-tier list then fails honestly). */
const MAX_RENDERED = 3_000_000;

/** The largest group of look-alike siblings that show a picture or a heading and carry no link. */
function linklessCards(): Element[] {
  const linkSelector = 'a[href], [data-href], [data-url]';
  let best: Element[] = [];
  const root = scope();
  for (const parent of [root, ...root.querySelectorAll('*')]) {
    const kids = [...parent.children];
    if (kids.length < 2) continue;
    const byToken = new Map<string, Element[]>();
    for (const k of kids) {
      if (!visible(k) || k.querySelector(linkSelector) !== null || k.matches(linkSelector))
        continue;
      if (k.querySelector('img, h1, h2, h3, h4, picture') === null) continue;
      const t = adapt(k);
      if (t === undefined) continue;
      const key = tokenOf(t);
      byToken.set(key, [...(byToken.get(key) ?? []), k]);
    }
    for (const group of byToken.values()) {
      const first = adapt(group[0] ?? null);
      if (
        group.length > best.length &&
        group.length >= 2 &&
        first !== undefined &&
        !inFurniture(chainOf(first))
      )
        best = group;
    }
  }
  return best;
}

/** Elements behind the tabs returned last, by label, so a click hits the tab and not a header link. */
let tabElements = new Map<string, Element>();

function tabs(): { label: string; href?: string }[] {
  const elements = [...scope().querySelectorAll('[role="tab"], button, a, li')];
  const infos = elements.map((el) => {
    const self = adapt(el);
    const href = el.getAttribute('href');
    return {
      el,
      info: {
        label: text(el),
        ...(href === null ? {} : { href: new URL(href, location.href).href }),
        chain: self === undefined ? [] : chainOf(self),
        role_tab: el.getAttribute('role') === 'tab',
        visible: visible(el),
      },
    };
  });
  const picked = tabCandidates(
    infos.map((i) => i.info),
    location.href,
  );
  tabElements = new Map(
    picked.flatMap((t) => {
      const hit = infos.find(
        (i) =>
          i.info.label === t.label &&
          i.info.visible &&
          !inFurniture(i.info.chain) &&
          i.info.href === t.href,
      );
      return hit === undefined ? [] : [[t.label, hit.el] as const];
    }),
  );
  return picked;
}

function promoLink(): string | undefined {
  const words = (PROMOTION_WORDS as string[]).map((w) => w.toLowerCase());
  for (const a of document.querySelectorAll('a[href]')) {
    const label = `${text(a)} ${a.getAttribute('href') ?? ''}`.toLowerCase();
    if (words.some((w) => label.includes(w)))
      return new URL(a.getAttribute('href') ?? '', location.href).href;
  }
  return undefined;
}

function collect(): Collected {
  cardElements = linklessCards();
  const promo = promoLink();
  const html = document.documentElement.outerHTML;
  return {
    dom_links: links(),
    rendered: html.length > MAX_RENDERED ? '' : html,
    tabs: tabs(),
    cards: cardElements.length,
    ...(promo === undefined ? {} : { promo_link: promo }),
    signals: {
      // A sign-in box in the header is site furniture, not a page behind a login (seen at G4).
      login_form: [...document.querySelectorAll('input[type="password"]')].some((el) => {
        const self = adapt(el);
        return visible(el) && (self === undefined || !inFurniture(chainOf(self)));
      }),
      load_more: [...document.querySelectorAll('button, a')].some((b) =>
        /^(load|show|see) more|ավելին|ещё|еще|voir plus/i.test(text(b)),
      ),
      modal: [...document.querySelectorAll('[role="dialog"], [aria-modal="true"]')].some(visible),
      drawer: [...document.querySelectorAll('[class*="drawer"]')].some(visible),
    },
  };
}

function textLines(): string[] {
  return (document.body.innerText || '')
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l.length >= 12)
    .sort((a, b) => b.length - a.length)
    .slice(0, 5);
}

function handle(c: ContentCommand): unknown {
  switch (c.cmd) {
    case 'collect':
      return collect();
    case 'text_lines':
      return textLines();
    case 'click_card': {
      // The picture or the title opens a card; a button may sign up, pay or bet (G4).
      const card = cardElements[c.n];
      const target = card?.querySelector('img, picture, h1, h2, h3, h4') ?? card;
      if (target === undefined || isRiskyAction(text(target))) return false;
      (target as HTMLElement).click();
      return true;
    }
    case 'click_tab': {
      const tab = tabElements.get(c.label);
      (tab as HTMLElement | undefined)?.click();
      return tab !== undefined;
    }
    case 'scroll':
      window.scrollTo(0, document.body.scrollHeight);
      return true;
    case 'main_frame': {
      // A frame of the same site that fills most of the window holds the page's content
      // (G4: adjarabet shows each promotion's terms in a frame).
      const area = window.innerWidth * window.innerHeight;
      const frames = [...document.querySelectorAll('iframe[src]')].flatMap((f) => {
        try {
          const src = new URL(f.getAttribute('src') ?? '', location.href).href;
          const r = f.getBoundingClientRect();
          return inDomain(src, c.domain) && r.width * r.height >= area * 0.4 ? [src] : [];
        } catch {
          return [];
        }
      });
      return frames[0] ?? null;
    }
    case 'iframes':
      return [...document.querySelectorAll('iframe[src]')].map(
        (f) => new URL(f.getAttribute('src') ?? '', location.href).href,
      );
  }
}

if (window.__betpromoContent !== true) {
  window.__betpromoContent = true;
  chrome.runtime.onMessage.addListener((message: ContentCommand, _sender, sendResponse) => {
    sendResponse(handle(message));
    return false;
  });
}
